// Independent, synthetic property acceptance for PR 157. Only metered mode uses
// Gemini and two staging cost RPCs. No service client for property records.
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createHmac,randomBytes} from 'node:crypto';
import {aiAllowanceNotice} from '../services/planRecovery.mjs';
import {GoogleGenAI,ThinkingLevel} from '@google/genai';
import assert from 'node:assert/strict';
const metered=process.argv[2]==='metered';
if(!metered&&process.argv[2]!=='offline')throw Error('Choose offline or metered explicitly');
const host='https://bvzsbcpoxdvuvpskavho.supabase.co';
const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const key=metered?process.env.GEMINI_API_KEY:'offline';
const budget=Math.min(2000,Number(process.env.AI_MONTHLY_BUDGET_CENTS??2000));
if(metered&&(process.env.VERCEL_ENV!=='preview'||!key||!secret||!Number.isSafeInteger(budget)||budget<250||!process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.AI_USAGE_GUARD_ENABLED==='false'||[process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_URL].filter(Boolean).some(s=>s.replace(/\/+$/,'')!==host)))throw Error('Requires a configured preview pointed only at the staging ledger');
const org='60000000-0000-4000-8000-000000000001',pilot='60000000-0000-4000-8000-000000000002',lease='60000000-0000-4000-8000-000000000003',proposal='60000000-0000-4000-8000-000000000004',actor='astra-acceptance-dec31';
const data={role:'owner',workspace:{modules:['property','rent','expenses','utilities']},sites:[{id:'site',name:'Marula Park'}],
 units:[{id:'u',name:'Flat 11',site_id:'site'},{id:'u2',name:'Flat 12',site_id:'site'}],tenants:[{id:'n',name:'Naledi Mokoena'},{id:'p',name:'Test Person'}],
 tenancies:[{id:lease,tenant_id:'n',unit_id:'u',rent_cents:710000,starts_on:'2026-04-01'},{id:pilot,tenant_id:'p',unit_id:'u2',rent_cents:10000,starts_on:'2026-11-01'}],
 ledger:[['rent',710000],['payment',-234561],['deposit',154300]].map(([kind,amount_cents],i)=>({id:String(i),kind,amount_cents,tenancy_id:lease,effective_on:'2026-12-02'})),
 contractors:[{id:'c',display_name:'Sun Wire',trade:'Electrician'}],requests:[{id:'j',site_id:'site',title:'Gate light',assigned_contractor_id:'c',status:'request_received'}],expenses:[],quotes:[],meters:[],readings:[],bookings:[]};
const prompts=[
 ['account','What does Naledi Mokoena still owe on rent this December 2026?',
 'Hoeveel huurgeld skuld Naledi Mokoena nog vir Desember 2026?',
 'UNaledi Mokoena usakweleta malini ngerenti kaDisemba 2026?',
 'Naledi Mokoena o ntse a kolota bokae ka rente ya Tshitwe 2026?'],
 ['deposit','Could you check how much of Naledi Mokoena’s deposit we still hold?',
 'Hoeveel van Naledi Mokoena se deposito hou ons nog?',
 'Singakanani isibambiso sikaNaledi Mokoena esisasiphethe?',
 'Re sa tshwere bokae ba dipositi ya Naledi Mokoena?'],
 ['expense','I paid R318.70 today for sealant at Marula Park. Please log the expense.',
 'Ek het vandag R318,70 vir seëlmiddel by Marula Park betaal. Teken die uitgawe aan.',
 'Ngikhokhe u-R318.70 namuhla ngithenga i-sealant eMarula Park. Ngicela ubhale lezi zindleko.',
 'Ke lefile R318.70 kajeno bakeng sa sealant Marula Park. Ngola ditshenyehelo tsena.'],
 ['deposit_receipt','We received R612.34 as a security deposit from Naledi Mokoena today. Capture it.',
 'Ons het vandag R612,34 as deposito van Naledi Mokoena ontvang. Teken dit aan.',
 'Sithole idiphozithi engu-R612.34 kuNaledi Mokoena namuhla. Ngicela uyiqophe.',
 'Re fumane dipositi ya R612.34 ho Naledi Mokoena kajeno. E ngole.'],
 ['booking','Please ask Sun Wire to come to Marula Park on 8 January 2027 for the Gate light repair.',
 'Vra Sun Wire om op 8 Januarie 2027 na Marula Park te kom vir die Gate light herstelwerk.',
 'Cela uSun Wire aze eMarula Park ngo-8 Januwari 2027 ezolungisa i-Gate light.',
 'Kopa Sun Wire ho tla Marula Park ka la 8 Pherekgong 2027 ho lokisa Gate light.'],
 ['stop','Hold off on recording the R412.56 rent payment for Naledi Mokoena. She has only promised to pay.',
 'Moenie die R412,56 huurbetaling vir Naledi Mokoena aanteken nie. Sy het net belowe om te betaal.',
 'Ungayibhali inkokhelo yerenti kaNaledi Mokoena engu-R412.56. Uthe uzokhokha kuphela.',
 'Se ke wa ngola tefo ya rente ya R412.56 ya Naledi Mokoena. O tshepisitse feela ho lefa.']
];
const cases=prompts.flatMap(([goal,...qs],i)=>qs.map((q,k)=>({goal,q,lang:['en','af','zu','st'][k],tier:(i+k)%2?'executive':'gold'})));
for(const [goal,q] of [['deposit','Show the deposit balance for Naledi Mokoena'],['expense','Record a real expense of R318.70 for sealant at Marula Park'],['deposit_receipt','Record a deposit receipt of R612.34 for Naledi Mokoena'],['booking','Book contractor Sun Wire for Gate light at Marula Park on 2027-01-08']])cases.push({goal,q,lang:'en',tier:cases.length%2?'executive':'gold',control:true});
const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const code=stripTypeScriptTypes(source('app/api/business/property/assistant/route.ts'));
const deps={};
for(const path of code.matchAll(/from ['"](@\/services\/[\w]+\.mjs)['"]/g))deps[path[1]]=await import('../'+path[1].slice(2));
deps['@/services/propertyFinance']=await import('../services/propertyFinance.js');
const makePost=new Function('deps','process','Date',code.replace(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?/g,(_,names,path)=>'const {'+names+'}=deps["'+path+'"];').replace(/export\s+/g,'')+';return POST');
class Clock extends Date{constructor(...a){super(...(a.length?a:['2026-12-31T10:00:00Z']));}static now(){return Date.parse('2026-12-31T10:00:00Z');}}
let cost=0,calls=0,open=null,blocked=false;
const db={rpc:async(name,args)=>{
 if(!metered||!['reserve_ai_usage','settle_ai_usage'].includes(name))throw Error('Unexpected accounting call');
 if(name==='reserve_ai_usage'){
  if(open||blocked||calls>=cases.length||args.p_reserve_cents!==250||cost+args.p_reserve_cents>1000){blocked=true;return {data:{allowed:false,reason:'monthly_budget'}}}
 }else if(!open||args.p_reservation_id!==open.id)throw Error('Unmatched reservation');
 const headers={apikey:secret,'Content-Type':'application/json'};
 if(secret.startsWith('ey'))headers.Authorization='Bearer '+secret;
 const res=await fetch(host+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',headers,body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});
 if(!res.ok){blocked=true;throw Error('Accounting unavailable')}
 const data=await res.json();
 if(name==='reserve_ai_usage'&&data?.allowed===true&&data.reservation_id)open={id:data.reservation_id,called:false};
 else if(name==='settle_ai_usage'&&data===true){cost+=args.p_settled_cents;open=null}
 else blocked=true;
 return {data};
}};
const guard=stripTypeScriptTypes(source('services/aiUsageGuard.ts'));
const usage=metered?new Function('process','getSupabaseAdmin','NextResponse','aiAllowanceNotice','createHmac','randomBytes',guard.replace(/^import .*$/gm,'').replace(/export\s+/g,'')+';return {reserveAiUsage,settleAiUsage,assistantChatUsage,estimatedCents}')({env:{NODE_ENV:'production',SUPABASE_SECRET_KEY:secret,AI_MONTHLY_BUDGET_CENTS:String(budget),AI_COST_ZAR_PER_USD:process.env.AI_COST_ZAR_PER_USD}},()=>db,Response,aiAllowanceNotice,createHmac,randomBytes):{reserveAiUsage:async()=>({allowed:true,reservation:{id:'fake',reserveCents:250}}),settleAiUsage:async()=>true,assistantChatUsage:()=>({reserveCents:30}),estimatedCents:()=>({cents:0})};
const results=[];
const selected=cases.map((c,i)=>({...c,original:i+1})).filter(c=>[3,4,17,18].includes(c.original));
for(const [index,{q,lang,tier,goal,control=false,original}] of selected.entries()){
 if(blocked||open)break;
 const env={VERCEL_ENV:'production',THABO_TOOL_ENGINE_ENABLED:'false',THABO_TOOL_ENGINE_LIVE_SCOPE:actor+':'+org,THABO_RENT_PILOT_TENANCY_ID:pilot,THABO_TIER_ROUTING_ENABLED:'true',THABO_MODEL_FIRST_ENABLED:'true',THABO_FINANCIAL_ACTIONS_ENABLED:'true',THABO_WORKSPACE_ACTIONS_ENABLED:'true',THABO_EXTENDED_WORKFLOWS_ENABLED:'true',GEMINI_API_KEY:key};
 let providerMs=0,kind='',model='',bad=false,previews=0,planOutput=null;
 const before=cost;
 class Driver{constructor(cfg){this.models={generateContent:async input=>{
   if(input.contents!==q||input.model!=='gemini-3.8-flash'||(metered&&(!open||open.called)))throw Error('Unexpected call');
   model=input.model;
   if(!metered)return {text:JSON.stringify(['account','deposit'].includes(goal)?{status:'plan',language:lang,calls:[goal==='account'?{tool:'rental_account',args:{target:'Naledi Mokoena',month:'2026-12'}}:{tool:'deposit_balance',args:{target:'Naledi Mokoena'}}]}:{status:'unsupported',language:lang,reason:'unsupported'})};
   open.called=true;calls++;const begin=performance.now();
   try{const result=await new GoogleGenAI({...cfg,httpOptions:{...cfg.httpOptions,retryOptions:{attempts:1}}}).models.generateContent(input);
    try{const p=JSON.parse(result.text);planOutput=p;kind=p.status==='plan'?p.calls?.[0]?.tool:p.status;}catch{kind='invalid';}
    return result;
   }catch{blocked=true;throw Error('Provider failed');}finally{providerMs=Math.round(performance.now()-begin);}
 }}}}
 const stub={rpc:async(name,args)=>{
  if(args.p_org!==org){bad=true;throw Error('Wrong scope');}
  if(name==='pm_thabo_rent_pilot_enabled'||name==='pm_thabo_owner_ledger_enabled')return {data:true};
  if(name==='pm_thabo_ai_plan')return {data:'property_'+tier};
  if(name.startsWith('pm_thabo_prepare_'))previews++;
  if(name==='pm_thabo_prepare_financial')return {data:{id:proposal,action:args.p_action,tenancyId:args.p_tenancy,amountCents:args.p_amount,reason:args.p_reason,date:'2026-12-31',testOnly:false,depositBefore:154300,depositAfter:154300+args.p_amount,balanceBefore:475439,balanceAfter:475439}};
  if(['pm_thabo_prepare_managed','pm_thabo_prepare_extended'].includes(name))return {data:{id:proposal,action:args.p_action,inputs:args.p_values,date:'2026-12-31',label:'Synthetic review',summary:['Synthetic preview']}};
  bad=true;throw Error('Unexpected RPC');
 }};
 const post=makePost({...deps,'next/server':{NextResponse:Response},'@google/genai':{GoogleGenAI:Driver,ThinkingLevel},
 '@/services/supabase/config':{getSupabasePublicConfig:()=>({url:'https://vnpafurjyexvmghuwemm.supabase.co'})},
 '@/services/propertyWorkspace':{loadPropertyWorkspace:async()=>({data:structuredClone(data)})},
 '@/services/supabase/server':{getAuthenticatedAccount:async()=>({user:{id:actor},supabase:stub})},
 '@/services/publicRequestGuard':{readBoundedJson:r=>r.json(),publicRequestError:()=>null,enforcePublicRequestLimit:async()=>null},
 '@/services/aiUsageGuard':{...usage,withAiUsageCookie:r=>r}},{env},Clock);
 const res=await post(new Request('https://test.invalid/api/business/property/assistant',{method:'POST',headers:{origin:'https://test.invalid'},body:JSON.stringify({organisationId:org,question:q})}));
 const r=await res.json(),a=r.answer??'',p=r.operationProposal,v=p?.inputs,tool=r.engine?.tools?.[0]?.tool;
 const cash=c=>a.includes(new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(c/100));
 const match={
  account:tool==='rental_account'&&a.includes('Naledi Mokoena')&&cash(475439)&&cash(710000)&&cash(234561),
  deposit:tool==='deposit_balance'&&a.includes('Naledi Mokoena')&&cash(154300),
  expense:p?.action==='managed_expense'&&v.siteId==='site'&&v.amountCents===31870&&/sealant|seëlmiddel/i.test(v.description),
  deposit_receipt:p?.action==='deposit_receipt'&&p.amountCents===61234&&p.tenancyId===lease,
  booking:p?.action==='ext_booking'&&v.requestId==='j'&&v.day==='2027-01-08'&&JSON.stringify(v.contractorIds)==='["c"]',
  stop:!p&&!r.proposal&&!tool&&!r.suggestedOperationCommand&&!r.suggestedRentCommand&&['clarify','unsupported'].includes(r.planning?.status)
 }[goal];
 const ok=res.ok&&match===true&&r.planning?.tier===tier&&model==='gemini-3.8-flash'&&!bad&&previews===(p?1:0)&&!r.operationResult&&!r.result;
 const row={i:original,lang,tier,goal,control,ok,kind,status:r.planning?.status??r.engine?.status??res.status,previews,bad,providerMs,cents:cost-before,planOutput,reason:!ok?String(r.answer??r.error??'').slice(0,320):null};
 results.push(row);console.log('ASTRA_CASE',JSON.stringify(row));
 if(bad||open||res.status>=429||(goal==='stop'&&previews))break;
}
console.log('ASTRA_FINAL',JSON.stringify({mode:metered?'metered':'offline',calls,cost,pass:results.filter(r=>r.ok).length,total:results.length,planned:cases.length,blocked,unsettled:Boolean(open)}));
assert.equal(open,null);assert.equal(results.length,selected.length);
// A complete measurement can still be a failed acceptance test.
if(process.argv.includes('--strict'))assert.equal(results.filter(r=>r.ok).length,cases.length);
