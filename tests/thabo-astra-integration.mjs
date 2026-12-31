// Independent offline integration. In-memory Postgres only. No network, real credentials or external delivery.
// Use an isolated checkout with @electric-sql/pglite 0.6.4 installed as a test-only dependency.
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {readFileSync,readdirSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import * as speech from '../services/propertyThaboVoice.mjs';
import * as followup from '../services/thaboPendingChoice.mjs';
import {ThinkingLevel} from '@google/genai';
const data={role:'owner',workspace:{modules:['property','rent','expenses','utilities']},tenancies:[{starts_on:'2026-04-01',rent_cents:500000}],expenses:[],quotes:[],meters:[],readings:[],bookings:[]};
const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const code=stripTypeScriptTypes(source('app/api/business/property/assistant/route.ts'));
const deps={};
for(const path of code.matchAll(/from ['"](@\/services\/[\w]+\.mjs)['"]/g))deps[path[1]]=await import('../'+path[1].slice(2));
deps['@/services/propertyFinance']=await import('../services/propertyFinance.js');
const makePost=new Function('deps','process','Date',code.replace(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?/g,(_,names,path)=>'const {'+names+'}=deps["'+path+'"];').replace(/export\s+/g,'')+';return POST');
const usage={reserveAiUsage:async()=>({allowed:true,reservation:{id:'fake',reserveCents:250}}),settleAiUsage:async()=>true,assistantChatUsage:()=>({reserveCents:30}),estimatedCents:()=>({cents:0})};
const client=new PGlite({extensions:{pgcrypto}});
const sql=(s,args)=>!args&&s.includes(';')?client.exec(s):client.query(s,args);
const one=async(s,args)=>(await sql(s,args)).rows[0];
try{
await sql(`create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;alter default privileges in schema public grant select,insert,update,delete on tables to authenticated;`);
for(const f of readdirSync('supabase/migrations').sort().filter(x=>/_(business_foundation|business_contractors_bookings|business_booking_indexes|business_marketplace_booking_recipient|property_management|property_ai_quality_entitlements|maintenance_initial_.*|pm_.*|thabo_.*|day_zero_business_integrity)\.sql$/.test(x)))
await sql(source('supabase/migrations/'+f));
await sql("set timezone='Africa/Johannesburg'");
await sql(source('supabase/tests/thabo_extended_workflows.sql').split('-- Synthetic historical observations only')[0]);
const ids=await one("select current_setting('qa.owner') actor,current_setting('qa.org') org,current_setting('qa.site') site,current_setting('qa.lease') lease,current_setting('qa.tenant') tenant,current_setting('qa.unit') unit,current_date::text today,to_char(current_date,'FMMonth YYYY') period,to_char(current_date,'YYYY-MM') ym,to_char(current_date-interval '1 month','FMMonth YYYY') prior,(current_date+3)::text as visit");
await sql("update pm_thabo_rent_pilot_grants set workspace_action_scopes=array['managed_tenant','managed_expense'],financial_test_enabled=true where actor_id=$1",[ids.actor]);
await sql("insert into pm_ai_quality_entitlements values($1,'property_gold','active',now()-interval '2 days',now()+interval '1 day','QA')",[ids.org]);
await sql('set local role authenticated');
const fixture={...data,sites:[{id:ids.site,name:'QA Court'}],units:[{id:ids.unit,name:'QA Unit 1',site_id:ids.site}],tenants:[{id:ids.tenant,name:'Fictional QA Tenant'}],tenancies:[{...data.tenancies[0],id:ids.lease,unit_id:ids.unit,tenant_id:ids.tenant}],ledger:[],requests:(await sql('select * from business_requests')).rows,contractors:(await sql('select * from business_contractors')).rows};
const env={VERCEL_ENV:'production',THABO_TOOL_ENGINE_ENABLED:'false',THABO_TOOL_ENGINE_LIVE_SCOPE:ids.actor+':'+ids.org,THABO_RENT_PILOT_TENANCY_ID:ids.lease,THABO_TIER_ROUTING_ENABLED:'true',THABO_MODEL_FIRST_ENABLED:'true',THABO_FINANCIAL_ACTIONS_ENABLED:'true',THABO_WORKSPACE_ACTIONS_ENABLED:'true',THABO_EXTENDED_WORKFLOWS_ENABLED:'true',GEMINI_API_KEY:'offline'};
const stub={rpc:async(name,args)=>{
 assert.match(name,/^pm_thabo_\w+$/);
 const keys=Object.keys(args);keys.forEach(k=>assert.match(k,/^p_\w+$/));
 await sql('savepoint t');
 try{const r=await one('select public.'+name+'('+keys.map((k,i)=>k+'=> $'+(i+1)).join(',')+') v',Object.values(args));await sql('release savepoint t');return {data:r.v}}
 catch(error){await sql('rollback to savepoint t');console.log('RPC',name,error.message);return {error}}
}};
class Driver{models={generateContent:async()=>({text:'{"status":"unsupported","language":"en","reason":"unsupported"}'})}}
 const post=makePost({...deps,'next/server':{NextResponse:Response},'@google/genai':{GoogleGenAI:Driver,ThinkingLevel},
 '@/services/supabase/config':{getSupabasePublicConfig:()=>({url:'https://vnpafurjyexvmghuwemm.supabase.co'})},
 '@/services/propertyWorkspace':{loadPropertyWorkspace:async()=>({data:structuredClone(fixture)})},
 '@/services/supabase/server':{getAuthenticatedAccount:async()=>({user:{id:ids.actor},supabase:stub})},
 '@/services/publicRequestGuard':{readBoundedJson:r=>r.json(),publicRequestError:()=>null,enforcePublicRequestLimit:async()=>null},
 '@/services/aiUsageGuard':{...usage,withAiUsageCookie:r=>r}},{env},Date);
async function ask(b){
 const body=typeof b==='string'?{question:b}:b;
 const res=await post(new Request('https://test.invalid/api/business/property/assistant',{method:'POST',headers:{origin:'https://test.invalid'},body:JSON.stringify({organisationId:ids.org,...body})}));
 const r=await res.json();
 console.log(res.status,body.question??Object.values(b)[1],r.planning?.tier??'',r.operationProposal?.action??r.operationResult?.action??r.reasonCode??(r.error??r.answer)?.slice(-130));
 return r
}
const decide=(p,kind,choice='confirm')=>ask({[kind+'Id']:p.id,[kind+'Decision']:choice});
const save=async(q,kind)=>{
 const {operationProposal:p,planning}=await ask(q);assert.ok(p,q);assert.equal(planning.tier,kind==='managed'?'gold':'executive');
 const {operationResult:r}=await decide(p,kind);assert.ok(r);
 const {operationResult:t}=await decide(p,kind);assert.ok(t.replayed);assert.equal(r.id,t.id);
};
const expense='Record a real expense of R249.89 for garden lights at QA Court';
// Execute the TS event handlers in isolation with a simulated speech device,
// synchronous state and the actual route as the only permitted fetch target.
async function simulateVoice() {
 const mic=source('app/business/property/thabo-voice-input.tsx');
 const portal=source('app/business/property/property-portal.tsx');
 const handlers=stripTypeScriptTypes(portal.slice(portal.indexOf(' function receiveVoiceInstruction'),portal.indexOf(' function openRecordedOperation')));
 const capture=stripTypeScriptTypes(mic.slice(mic.indexOf(' function finish()'),mic.indexOf(' async function finishAi')));
 const seen=[];
 const http=async(url,init)=>{
   assert.equal(url,'/api/business/property/assistant');
   const body=JSON.parse(init.body);
   assert.equal(body.organisationId,ids.org);
   seen.push(body);
   return post(new Request('https://test.invalid'+url,{...init,headers:{...init.headers,origin:'https://test.invalid'}}));
 };
 const actions=new Function('fetch','org','helpers','assert',`
 const {reviewPropertyVoiceTranscript,finalPropertySpeech,pendingTenantChoice,resolvePendingTenantChoice,pendingWorkflowChoice,resolvePendingWorkflowChoice}=helpers;
 let session,question='',operationProposal=null,voiceCapturing=false,answer='',language='en-ZA';
 const active={},pendingTenant={},pendingWorkflow={},rentBusy={},rentProposal=null,cloudEnabled=false;
 const window={SpeechRecognition:class{start(){session=this}}};
 const callbacks={current:{onCaptureChange:v=>voiceCapturing=v,onTranscript:receiveVoiceInstruction}};
 const noop=()=>{},jump=noop,setPhase=noop,setStatus=noop,setVoiceDraft=noop,setAssistantRecovery=noop,
 setSuggestedRentCommand=noop,setSuggestedOperationCommand=noop,setSuggestedReadQuestion=noop,setThinking=noop,
 setRentResult=noop,setOperationResult=noop,setStatementHref=noop,setRentWarning=noop,
 setAnswer=v=>answer=v,setQuestion=v=>question=v,setOperationProposal=v=>operationProposal=v;
 const isExtended=a=>a.startsWith('ext_'),isManaged=a=>a.startsWith('managed_'),isFinancial=()=>false;
 ${capture}
 ${handlers}
 return {
  speak(text){
   device();assert.equal(voiceCapturing,true);
   session.onresult({results:[{isFinal:false,0:{transcript:'ignore partial'}},{isFinal:true,0:{transcript:text}}]});
   session.onend();assert.equal(voiceCapturing,false);
  },
  edit:setQuestion,read:()=>question,proposal:()=>operationProposal,cancel:()=>decideOperation('cancel'),
  async send(){ask({preventDefault:noop});for(let i=0;i<500&&rentBusy.current;i++)await new Promise(r=>setTimeout(r,5));assert.ok(!rentBusy.current,answer);}
 };
 `)(http,ids.org,{...speech,...followup},assert);
 actions.speak('Record a real expense of R238 for paint at QA Court');
 assert.equal(actions.read(),'Record a real expense of R238 for paint at QA Court');
 actions.edit(actions.read().replace('238','328'));
 assert.equal(seen.length,0);
 await actions.send();assert.equal(actions.proposal()?.inputs.amountCents,32800);
 await actions.cancel();assert.equal(seen[1].managedDecision,'cancel');
 actions.speak('create new tenant called Jason');
 assert.equal(actions.read(),'create new tenant called Jason');
 await actions.send();
 actions.speak('Yes, the test one please');await actions.send();
 assert.equal(seen[3].reviewSuggestedOperation,true);
 assert.equal(actions.proposal()?.label,'Thabo Test Jason');
 await actions.cancel();
 actions.speak('Send Fictional QA Tenant her rental statement by email');
 await actions.send();assert.equal(seen.length,6);
 actions.speak(ids.ym);await actions.send();assert.equal(seen.length,6);
 assert.equal(actions.read(),'email rental statement for Fictional QA Tenant for '+ids.period);
 actions.edit(actions.read().replace(ids.period,ids.prior));
 await actions.send();assert.equal(seen[6].question,'email rental statement for Fictional QA Tenant for '+ids.prior);
 assert.equal(actions.proposal()?.action,'ext_statement');await actions.cancel();
 assert.equal((await one('select count(*)::int n from pm_expenses')).n,0);
 assert.equal((await one('select count(*)::int n from pm_tenants')).n,1);
 console.log('PASS speech correction, replacement, tenant follow-up, statement edit, cancellations');
}
await simulateVoice();

let p=(await ask(expense)).operationProposal;
await decide(p,'managed','cancel');
assert.equal((await one('select count(*)::int n from pm_expenses')).n,0);
await save(expense,'managed');
assert.deepEqual((await sql('select amount_cents::int cents,description from pm_expenses')).rows,[{cents:24989,description:'garden lights'}]);
await save('Add a real tenant called QA Petra','managed');
assert.equal((await one("select count(*)::int n from pm_tenants where name='QA Petra'")).n,1);
await sql("reset role; update pm_ai_quality_entitlements set plan_code='property_executive'; set local role authenticated");
await save('Record a deposit receipt of R127.89 for Fictional QA Tenant','financial');
assert.deepEqual((await sql('select amount_cents::int cents,kind from pm_ledger')).rows,[{cents:12789,kind:'deposit'}]);
await save('Record WhatsApp consent for contractor Synthetic Alpha','extended');
await save('Ask the current contractor to quote on Broken synthetic latch at QA Court','extended');
await sql('reset role');assert.deepEqual((await sql('select state from pm_thabo_outbox')).rows,[{state:'queued'}]);await sql('set local role authenticated');
const book='Book contractor Synthetic Alpha for Broken synthetic latch at QA Court on '+ids.visit;
p=(await ask(book)).operationProposal;
await decide(p,'extended','cancel');
const quote=await one("select business_record_quote($1,$2,'Synthetic Alpha',250.75,'Test quote') id",[ids.org,fixture.requests[0].id]);
await sql("select business_decide_quote($1,$2,'approved',true)",[ids.org,quote.id]);
// The following tests exercise the same business functions as the standard form.
const approved=await one("select status,contractor_id from business_quotes where id=$1",[quote.id]);
assert.equal(approved.status,'approved');
const gaps=[];
const after=await ask(book);
if(!after.operationProposal){
 gaps.push('C05 approved name-only quotation cannot be booked');
 assert.equal(approved.contractor_id,null);
 // Separate positive control with an explicitly linked synthetic contractor.
 // No name matching or implicit contractor selection in the product.
 await sql('reset role');
 await sql('update business_quotes set contractor_id=$1 where id=$2',[fixture.requests[0].assigned_contractor_id,quote.id]);
 await sql('set local role authenticated');
}else await decide(after.operationProposal,'extended','cancel');
const extended=q=>save(q,'extended');
await extended('Record contractor Synthetic Alpha confirmed available at QA Court on '+ids.visit);
const find='Find one available electrician for QA Court on '+ids.visit;
assert.match((await ask(find)).answer,/Synthetic Alpha/);
await extended(book);
fixture.bookings=(await sql('select id,request_id,contractor_id,status,starts_at::text from business_bookings')).rows;
assert.equal(fixture.bookings.length,1);
assert.equal(fixture.bookings[0].status,'pending');
assert.doesNotMatch((await ask(find)).answer,/Synthetic Alpha/);
await extended('Cancel the booking for Broken synthetic latch with Synthetic Alpha at QA Court on '+ids.visit+' and notify by WhatsApp');
assert.equal((await one('select status from business_bookings')).status,'cancelled');
for(const person of ['Synthetic Beta','Synthetic Gamma'])await extended('Record WhatsApp consent for contractor '+person);
await extended('Invite contractors Synthetic Beta and Synthetic Gamma to quote on Broken synthetic latch at QA Court');
assert.match((await ask('List vacancies for November 2026')).answer,/history does not cover/);
const mutate=async(action,p)=>(await one('select pm_mutate($1,$2,$3) v',[ids.org,action,{...p,confirm:true}])).v.id;
const meterId=await mutate('meter',{unitId:ids.unit,name:'QA water',kind:'water',tariffCents:3745,fixedCents:100,initial:80,date:(await one('select (current_date-10)::text d')).d});
const tariff='Set the agreed water tariff at QA Court to R40 per kL effective '+ids.today;
assert.equal((await ask(tariff)).operationProposal,undefined);
await mutate('reading',{meterId,tenancyId:ids.lease,current:95,date:ids.today});
await extended(tariff);
assert.deepEqual(await one('select tariff_cents::int price,amount_cents::int amount from pm_readings'),{price:3745,amount:56275});
assert.equal((await one('select tariff_cents::int price from pm_meters')).price,4000);
for(const [kind,description,reference] of [['deposit','Key deposit','QAKEY'],['charge','Lock invoice','QAINV']])
 await mutate('ledger',{tenancyId:ids.lease,kind,amountCents:90000,date:ids.today,description,reference,key:'qa-'+reference});
await extended('Allocate R325.78 from key deposit reference QAKEY to invoice reference QAINV for QA Unit 1 at QA Court');
assert.deepEqual((await sql("select amount_cents::int amount from pm_ledger where kind='deposit_allocation'")).rows,[{amount:-32578}]);
await extended('Email rental statement for Fictional QA Tenant for '+ids.period);
await sql('reset role');
assert.equal((await one("select count(*)::int n from pm_thabo_outbox where purpose='ext_statement' and state='queued'")).n,1);
assert.equal((await one("select count(*)::int n from pm_thabo_outbox where purpose='ext_invite' and state='queued'")).n,2);
await sql('set local role authenticated');
for(const [a,d] of [[520,'paint if the owner approves'],[480,'plumbing yesterday'],[100,'parts and R55 for paint']]){
 const r=await ask('Record a real expense of R'+a+' for '+d+' at QA Court');console.log(r.operationProposal?.inputs,r.operationProposal?.date);
 if(r.operationProposal){gaps.push('Expense preview prepared with '+d);await decide(r.operationProposal,'managed','cancel');}
}
env.THABO_TOOL_ENGINE_LIVE_SCOPE='';
assert.equal((await ask('Add a real tenant called QA Mary')).reasonCode,'TENANT_FORM_REQUIRED');
assert.equal((await ask('Record a real expense of R328 for plumbing at QA Court')).operationProposal,undefined);
assert.equal((await one('select count(*)::int n from pm_expenses')).n,1);
console.log('ASTRA_INTEGRATION',JSON.stringify({gaps}));
if(!process.argv.includes('--observe'))assert.deepEqual(gaps,[]);
}finally{await sql('rollback');await client.close()}
