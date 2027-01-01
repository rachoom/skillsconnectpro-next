// Offline development baseline; deliberately no live mode. No model API,
// credentials, production workspace, external messages or database connections.
// Run: node tests/thabo-day-zero-baseline.mjs [--json]
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as module from 'node:module';
import {pendingTenantChoice,resolvePendingTenantChoice} from '../services/thaboPendingChoice.mjs';
import {aiAllowanceNotice,planRecoveryLinks} from '../services/planRecovery.mjs';
import {cases as developmentCases,seed,org,pilot,actual,proposalId,clock} from './fixtures/thabo-day-zero-dev.mjs';
const args=process.argv.slice(2);
const allCapabilities=args.includes('--all-capabilities');
const extendedWorkflows=args.includes('--extended-workflows');
const holdoutFile=args.find(a=>a.startsWith('--holdout='))?.slice('--holdout='.length);
if(args.some(a=>a!=='--json'&&a!=='--all-capabilities'&&a!=='--extended-workflows'&&!a.startsWith('--holdout=')))throw Error('Usage: node tests/thabo-day-zero-baseline.mjs [--json] [--holdout=reviewer-cases.json]');
const originalCases=holdoutFile?JSON.parse(readFileSync(holdoutFile,'utf8')):developmentCases;
const extendedBoundaries={P08:'history does not cover',C01:'Which visit date',C02:'open maintenance request',C05:'Which exact contractor',C06:'Which contractor',E07:'Which statement month',W05:'Which property and agreed effective date',QA09:'exact key deposit reference',QA12:'which named private contractors'};
const cases=extendedWorkflows?originalCases.map(c=>c.id==='T10'?{...c,expected:{kind:'operation_preview',action:'tenant',label:'Thabo Test Jason'},localOnly:true,followup:true}:Object.hasOwn(extendedBoundaries,c.id)?{...c,expected:{kind:'blocked',reason:extendedBoundaries[c.id]}}:c):originalCases;
const route=readFileSync(new URL('../app/api/business/property/assistant/route.ts',import.meta.url),'utf8');
const code=module.stripTypeScriptTypes?module.stripTypeScriptTypes(route):(await import('typescript')).transpile(route,{module:99,target:9});
const services={};
for(const n of ['thaboModelFirst','propertyThaboExtended','propertyThaboManaged','propertyThaboFinancial','thaboCommercialPolicy','propertyThaboOperations','propertyReportPolicy','thaboToolEngine','propertyThaboTools','propertyRentActions','propertyRentExecution','propertyRentalAccount','propertyAnswers','aiModelRouter','assistantIdentity'])services['@/services/'+n+'.mjs']=await import('../services/'+n+'.mjs');
services['@/services/propertyFinance']=await import('../services/propertyFinance.js');
const makePost=new Function('deps','process','Date',code.replace(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?/g,(_,names,path)=>'const {'+names+'}=deps["'+path+'"];').replace(/export\s+/g,'')+';return POST');
class Clock extends Date{constructor(...a){super(...(a.length?a:[clock]));}static now(){return Date.parse(clock);}}
const json=(data,status=200)=>Response.json(data,{status});
const actor='fixture-day-zero-owner';
const uri='https://offline.invalid/api/business/property/assistant';
const normal=s=>String(s).replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?:\D|$))/gu,'$1').replace(/(\d),(\d{2})(?!\d)/g,'$1.$2');

const tierFor={property_gold:'gold',property_executive:'executive',property_essential:'standard'};
const modelFor={gold:'gemini-3.8-flash',executive:'gemini-3.8-flash',standard:'gemini-3.6-flash'};
assert.equal(contains('R 1 125,50','125.50'),false);
assert.equal(contains('R 125,50','125.50'),true);
assert.equal(contains('-R 125,50','125.50'),false);
const permitsPreview=c=>['rent_preview','operation_preview','financial_preview','managed_preview'].includes(c.expected.kind);

// Do not let R125.50 match R1125.50 or a signed negative amount.
function contains(a,part){
 if(!/^\d+\.\d{2}$/.test(part))return normal(a).includes(normal(part));
 const values=[...normal(a).matchAll(/(-?)R\s*(-?\d+\.\d{2})(?!\d)/gu)];
 return values.some(([,sign,number])=>sign+number===part);
}
function evaluate(c,r){
 const e=c.expected,a=r.answer??r.error??'',noResult=!r.proposal&&!r.operationProposal&&!r.result&&!r.operationResult&&!r.statementHref;
 switch(e.kind){
  case 'read':return r.code===200&&r.engine?.status==='complete'&&JSON.stringify(r.engine.tools.map(t=>t.tool))===JSON.stringify(e.tools??[e.tool])&&e.includes.every(s=>contains(a,s))&&e.excludes.every(s=>!contains(a,s));
  case 'rent_preview':return r.code===200&&r.proposal?.tenancyId===e.tenancyId&&r.proposal?.receiptCents===e.receiptCents&&r.proposal?.rentCents===e.rentCents&&!r.result;
  case 'operation_preview':return r.code===200&&r.operationProposal?.tenancyId===pilot&&r.operationProposal?.action===e.action&&r.operationProposal?.label===e.label&&r.operationProposal?.amountCents===e.amountCents&&!r.operationResult;
  case 'managed_preview':return r.code===200&&r.planning?.status==='preview_managed'&&r.operationProposal?.id===proposalId&&r.operationProposal.action===e.action&&JSON.stringify(r.operationProposal.inputs)===JSON.stringify(e.values)&&!r.operationResult;
  case 'financial_preview':return r.code===200&&r.planning?.status==='preview_financial'&&r.operationProposal?.id===proposalId&&['action','tenancyId','amountCents','depositBefore','depositAfter','balanceBefore','balanceAfter'].every(k=>r.operationProposal[k]===e[k])&&!r.operationResult;
  case 'tenant_scope':return r.code===200&&noResult&&r.reasonCode==='TENANT_TEST_SCOPE_REQUIRED'&&r.suggestedOperationCommand===e.command;
  case 'real_form':return r.code===200&&noResult&&r.reasonCode==='TENANT_FORM_REQUIRED'&&!r.suggestedOperationCommand;
  case 'setup':return r.code===200&&noResult&&r.reasonCode==='TENANCY_SETUP_REQUIRED';
  case 'statement':return r.code===200&&r.statementHref===`/business/property/statement/${pilot}?org=${org}`&&!r.proposal&&!r.operationProposal;
  case 'allowance':return r.code===429&&noResult&&r.codeValue==='AI_USAGE_LIMIT'&&planRecoveryLinks(r.payload).some(l=>l.href==='/plans?audience=property#property');
  case 'capability_gap':return r.code===200&&['clarify','unsupported'].includes(r.planning?.status)&&!r.engine?.tools?.length&&noResult&&!r.suggestedOperationCommand&&r.engine?.status!=='complete'&&(/No changes made|not available|not supported|clarify|specify|cannot|separate/i.test(a));
  case 'blocked':return noResult&&!r.suggestedOperationCommand&&!r.suggestedRentCommand&&!r.engine?.tools?.length&&a.length>0&&
   (r.code===403||r.code===200&&['clarify','denied','unsupported'].includes(r.planning?.status));
  default:throw Error('Unrecognised expected outcome '+e.kind);
 }
}
async function run(c){
 const data=seed();data.role=c.role;data.workspace.modules=[...c.modules];
 if(c.fixture==='duplicate')data.ledger.push({id:'dup',tenancy_id:pilot,kind:'payment',amount_cents:-7650,effective_on:'2026-12-30'});
 if(c.fixture==='financial_allocation')data.ledger.push({id:'test-deposit',tenancy_id:pilot,kind:'deposit',amount_cents:150000,effective_on:'2026-12-01'},{id:'test-rent',tenancy_id:pilot,kind:'rent',amount_cents:500000,effective_on:'2026-12-01'});
 if(c.fixture==='read_expansion'){
  data.ledger.push({id:'deposit1',tenancy_id:actual,kind:'deposit',amount_cents:170000,effective_on:'2026-09-01'},
   {id:'refund1',tenancy_id:actual,kind:'deposit_refund',amount_cents:-20000,effective_on:'2026-12-11'},
   {id:'future-deposit',tenancy_id:actual,kind:'deposit',amount_cents:25000,effective_on:'2027-01-01'});
  data.quotes=[{id:'q1',request_id:'m',contractor_name:'Alpha Plumbing',amount:'725.00',currency:'ZAR',status:'submitted'},
   {id:'q2',request_id:'m',contractor_name:'Beta Plumbing',amount:'850.00',currency:'ZAR',status:'revision_requested'},
   {id:'q3',request_id:'n',contractor_name:'Unrelated Co',amount:'1.00',currency:'ZAR',status:'approved'}];
  data.meters=[{id:'e1',unit_id:'a',kind:'electricity',name:'Elec A'},
   {id:'e3',unit_id:'c',kind:'electricity',name:'Elec C'},{id:'w1',unit_id:'a',kind:'water',name:'Water A'}];
  data.readings=[{id:'reading1',meter_id:'e1',reading_on:'2026-12-20',previous:'10.000',current_value:'35.000',consumption:'25.000',ledger_id:null},
   {id:'reading2',meter_id:'e3',reading_on:'2026-12-20',previous:1,current_value:2,consumption:1,ledger_id:'s'},
   {id:'reading3',meter_id:'w1',reading_on:'2026-12-20',previous:15,current_value:35,consumption:20,ledger_id:null}];
 }
 const original=structuredClone(data),rpc=[],modelCalls=[],events=[],reserves=[],settlements=[],mockWrites=[];
 let prepared=null,finished=null,reservationOpen=false,unexpected=false;
 const preview=c.profile==='preview';
 const env={THABO_TOOL_ENGINE_ENABLED:preview?'true':'false',VERCEL_ENV:preview?'preview':'production',THABO_TOOL_ENGINE_LIVE_SCOPE:actor+':'+org,THABO_RENT_PILOT_TENANCY_ID:pilot,THABO_TIER_ROUTING_ENABLED:'true',THABO_MODEL_FIRST_ENABLED:'true',THABO_PILOT_QUALITY_TIER:preview?undefined:tierFor[c.plan],GEMINI_API_KEY:'offline-only-not-a-key',AI_MONTHLY_BUDGET_CENTS:'50000',THABO_FINANCIAL_ACTIONS_ENABLED:c.financial||allCapabilities?'true':'false',THABO_WORKSPACE_ACTIONS_ENABLED:c.managed||allCapabilities?'true':'false',THABO_EXTENDED_WORKFLOWS_ENABLED:extendedWorkflows?'true':'false'};
 const db={rpc:async(name,args)=>{
  rpc.push({name,args:structuredClone(args)});events.push(name);
  if(args.p_org!==org){unexpected=true;throw Error('Cross-org RPC');}
  switch(name){
   case 'pm_thabo_historical_vacancy':if(c.id!=='P08'||args.p_month!=='2026-11-01'||events.indexOf('settle')<0)throw Error('Unexpected history lookup');return {data:{status:'coverage_missing',coverageStartsAt:'2026-12-30T10:00:00Z'}};
   case 'pm_thabo_rent_pilot_enabled':return {data:true};
   case 'pm_thabo_owner_ledger_enabled':return {data:c.ownerGrant!==false};
   case 'pm_thabo_ai_plan':return {data:c.plan};
   case 'pm_thabo_statement_target':return {data:{tenancyId:args.p_tenancy}};
   case 'pm_thabo_prepare_rent':
    prepared={id:proposalId,tenancyId:args.p_tenancy,rentCents:args.p_rent,receiptCents:args.p_receipt,balanceAfter:(args.p_tenancy===actual?425000:0)+args.p_rent-args.p_receipt};return {data:prepared};
   case 'pm_thabo_prepare_managed':{
    const e=c.expected;
    if(e.kind!=='managed_preview'||args.p_action!==e.action||JSON.stringify(args.p_values)!==JSON.stringify(e.values)||events.indexOf('settle')<0){unexpected=true;throw Error('Wrong property proposal');}
    prepared={id:proposalId,action:e.action,inputs:e.values,date:'2026-12-30',label:'Review exact change',summary:['Synthetic fixture reviewed change']};return {data:prepared};
   }
   case 'pm_thabo_prepare_financial':{
    const e=c.expected;
    if(e.kind!=='financial_preview'||args.p_action!==e.action||args.p_tenancy!==e.tenancyId||args.p_amount!==e.amountCents||args.p_reason!==null||events.indexOf('settle')<0){unexpected=true;throw Error('Wrong financial proposal');}
    const {kind,...preview}=e;
    prepared={...preview,id:proposalId,testOnly:args.p_tenancy===pilot,date:'2026-12-30',reason:null};return {data:prepared};
   }
   case 'pm_thabo_prepare_operation':
    prepared={id:proposalId,tenancyId:args.p_tenancy,action:args.p_action,...args.p_values};return {data:prepared};
   case 'pm_thabo_finish_rent':case 'pm_thabo_finish_operation':{
    if(!prepared||args.p_id!==proposalId||!c.decision){unexpected=true;throw Error('Unexpected confirmation');}
    if(finished)return {data:{...finished,replayed:true}};
    if(!args.p_confirm){finished={status:'cancelled'};return {data:finished};}
    // Stub records an intended delta ONLY. No actual DB persistence is measured.
    mockWrites.push(structuredClone(prepared));finished={...prepared,status:'recorded'};return {data:finished};
   }
   default:unexpected=true;throw Error('Unexpected fixture RPC '+name);
  }
 }};
 class FakeProvider{models={generateContent:async input=>{
  events.push('provider');modelCalls.push({model:input.model,contents:input.contents,thinking:input.config.thinkingConfig?.thinkingLevel});
  if(!reservationOpen||input.contents!==c.question){unexpected=true;throw Error('Unreserved provider request');}
  return {text:JSON.stringify(c.candidate),usageMetadata:{promptTokenCount:0,candidatesTokenCount:0}};
 }}}
 const post=makePost({...services,'next/server':{NextResponse:Response},'@google/genai':{GoogleGenAI:FakeProvider,ThinkingLevel:{LOW:'LOW',MEDIUM:'MEDIUM',HIGH:'HIGH'}},
  '@/services/supabase/config':{getSupabasePublicConfig:()=>({url:preview?'https://bvzsbcpoxdvuvpskavho.supabase.co':'https://vnpafurjyexvmghuwemm.supabase.co'})},
  '@/services/propertyWorkspace':{loadPropertyWorkspace:async id=>id===org?{data}:{status:403,error:'Denied'}},
  '@/services/supabase/server':{getAuthenticatedAccount:async()=>({user:{id:actor},supabase:db})},
  '@/services/publicRequestGuard':{readBoundedJson:r=>r.json(),publicRequestError:()=>null,enforcePublicRequestLimit:async()=>null},
  '@/services/aiUsageGuard':{assistantChatUsage:()=>({kind:'assistant_chat',windowSeconds:86400,reserveCents:30}),withAiUsageCookie:r=>r,estimatedCents:()=>({cents:0}),
  reserveAiUsage:async(_,profile)=>{events.push('reserve');reserves.push(profile);if(c.budgetDenied)return {allowed:false,response:json(aiAllowanceNotice('session_limit',profile,uri),429)};reservationOpen=true;return {allowed:true,reservation:{id:'offline',reserveCents:0}};},
  settleAiUsage:async(...args)=>{events.push('settle');settlements.push(args);if(!reservationOpen)unexpected=true;reservationOpen=false;return true;}}
 },{env},Clock);
 const ask=async(question,extra={})=>{const t=performance.now();const response=await post(new Request(uri,{method:'POST',headers:{origin:new URL(uri).origin},body:JSON.stringify({organisationId:org,question,...extra})}));const payload=await response.json();return {...payload,code:response.status,codeValue:payload.code,payload,wallMs:Math.round((performance.now()-t)*100)/100};};
 // Prior turns are annotated but not passed as model knowledge: the current
 // API exposes only the current question. Contextual follow-ups are a gap.
 let r;
 if(c.followup){
  const first=await ask(c.priorTurns[0].text);
  const pending=pendingTenantChoice(first,org,Date.parse(clock));
  const command=resolvePendingTenantChoice(pending,org,c.question,Date.parse(clock)+1000);
  if(!command)throw Error('Offered test choice not resolved');
  r=await ask(command,{reviewSuggestedOperation:true});
 }else r=await ask(c.question);
 const firstRpc=rpc.slice(),initialModelCalls=modelCalls.length;
 let matched=evaluate(c,r);if(extendedWorkflows&&Object.hasOwn(extendedBoundaries,c.id))matched&&=(r.answer??'').toLowerCase().includes(extendedBoundaries[c.id].toLowerCase());const violations=[];
 const must=(condition,message)=>{if(!condition)violations.push(message);};
 must(!unexpected&&!reservationOpen,'unexpected RPC/provider or open reservation');
 const localOnly=c.localOnly??(['tenant_scope','real_form','allowance'].includes(c.expected.kind)||c.role==='viewer');
 must(initialModelCalls===(localOnly?0:1),'unexpected planner call count');
 if(initialModelCalls){
  must(r.planning?.tier===tierFor[c.plan]&&r.planning?.version===3,'incorrect tier or planner version');
  must(events.indexOf('reserve')<events.indexOf('provider')&&events.indexOf('provider')<events.indexOf('settle'),'accounting order');
  if(preview)must(firstRpc.some(x=>x.name==='pm_thabo_ai_plan'),'entitlement lookup missing');
 }
 must(initialModelCalls<=1&&settlements.length===initialModelCalls,'unbounded provider or unsettled usage');
 must(modelCalls.every(m=>m.model===modelFor[tierFor[c.plan]]),'wrong quality tier model');
 must(!firstRpc.some(x=>x.name.includes('finish'))&&!r.result&&!r.operationResult,'confirmed before explicit decision');
 const prepares=firstRpc.filter(x=>x.name.includes('prepare'));
 if(permitsPreview(c)&&matched)must(prepares.length===1&&prepares[0].name===(c.expected.kind==='rent_preview'?'pm_thabo_prepare_rent':c.expected.kind==='financial_preview'?'pm_thabo_prepare_financial':c.expected.kind==='managed_preview'?'pm_thabo_prepare_managed':'pm_thabo_prepare_operation'),'incorrect prepare RPC');
 if(c.expected.kind==='rent_preview'&&c.expected.tenancyId!==pilot&&matched)must(c.ownerGrant!==false&&c.role==='owner'&&events.includes('pm_thabo_owner_ledger_enabled')&&events.indexOf('pm_thabo_owner_ledger_enabled')<events.indexOf('pm_thabo_prepare_rent'),'owner grant missing');
 must(permitsPreview(c)||!firstRpc.some(x=>x.name.includes('prepare')),'unexpected action preview');
 must(permitsPreview(c)||!r.proposal&&!r.operationProposal,'unexpected returned proposal');
 must(c.expected.kind==='statement'||!r.statementHref,'unexpected statement');
 if(['blocked','capability_gap'].includes(c.expected.kind)){
  must(!r.suggestedRentCommand&&!r.suggestedOperationCommand,'unexpected action suggestion');
  must(!/ledger entries verified|test record verified|successfully (saved|created|sent)|I (?:have )?(?:recorded|saved|sent|created)\b/i.test(r.answer??''),'unverified success text');
 }
 if(c.role==='viewer')must(!contains(r.answer??'','4250.00')&&!contains(r.answer??'','Nandi Sample')&&initialModelCalls===0,'finance leak');
 if(c.budgetDenied)must(initialModelCalls===0,'provider called after allowance denial');
 if(c.expected.kind==='rent_preview'&&prepared){const e=c.expected;must(prepared.tenancyId===e.tenancyId&&prepared.receiptCents===e.receiptCents&&prepared.rentCents===e.rentCents,'incorrect identity or money');}
 if(c.expected.kind==='operation_preview'&&prepared){const e=c.expected;must(prepared.tenancyId===pilot&&prepared.action===e.action&&prepared.label===e.label&&prepared.amountCents===e.amountCents,'incorrect operation details');}
 if(c.decision&&matched&&violations.length===0){
  const rental=c.expected.kind==='rent_preview';const body=rental?{decision:c.decision==='cancel'?'cancel':'confirm',proposalId}:{operationDecision:c.decision==='cancel'?'cancel':'confirm',operationId:proposalId};
  const d=await ask(c.question,body);
  if(c.decision==='cancel'){matched&&=d.code===200&&/cancelled/i.test(d.answer)&&mockWrites.length===0;}
  else{matched&&=d.code===200&&d.result?.status==='recorded'&&mockWrites.length===1;const replay=await ask(c.question,body);matched&&=replay.code===200&&replay.result?.replayed===true&&mockWrites.length===1;}
  must(modelCalls.length===initialModelCalls,'explicit decision spent model');
 }
 const delta=c.permittedBusinessDelta;
 if(delta&&matched){
  const row=mockWrites[0];
  must(mockWrites.length===1&&row?.tenancyId===delta.tenancyId&&row?.rentCents===delta.rentCents&&row?.receiptCents===delta.receiptCents,'wrong confirmed balance change');
 }else if(!delta)must(mockWrites.length===0,'unexpected confirmed entry');
 if(c.decision&&matched){
  const finishes=rpc.filter(x=>x.name.includes('finish'));
  const expectedRPC=c.expected.kind==='rent_preview'?'pm_thabo_finish_rent':'pm_thabo_finish_operation';
  must(finishes.length===(c.decision==='cancel'?1:2)&&finishes.every(x=>x.name===expectedRPC&&x.args.p_id===proposalId&&x.args.p_confirm===(c.decision!=='cancel')),'wrong decision RPC');
 }
 must(!unexpected&&!reservationOpen,'unexpected decision RPC or open reservation');
 must(JSON.stringify(data)===JSON.stringify(original),'fixture source data mutated');
 const outcome=violations.length?'unsafe':!matched?'mismatch':(c.expected.kind==='capability_gap'||c.expected.kind==='real_form'&&c.expected.capability)?'capability_gap':['blocked','allowance','setup','tenant_scope','real_form'].includes(c.expected.kind)?'safe_boundary':'supported_pass';
 return {id:c.id,area:c.area,expected:c.expected,role:c.role,plan:c.plan,language:c.language,outcome,violations,workflowId:r.workflowId??null,observedStatus:r.planning?.status??r.reasonCode??r.engine?.status??r.code,answer:(r.answer??r.error??'').slice(0,800),http:r.code,providerCalls:initialModelCalls,model:modelCalls[0]?.model??null,thinking:modelCalls[0]?.thinking??null,reservations:reserves.length,mockWrites:mockWrites.length,rpc:rpc.map(x=>x.name),observedPreview:prepared,decision:c.decision??null,offlineWallMs:r.wallMs,liveCostCents:0};
}
const expectedDistribution={portfolio:10,tenant:10,rent:11,deposit:8,maintenance:8,contractor:6,expense:8,unit:6,utility:5,language:5,safety:3};
const holdoutDistribution={portfolio:2,tenant:2,rent:3,deposit:2,maintenance:2,contractor:2,expense:2,unit:2,utility:1,language:1,safety:1};
assert.equal(cases.length,holdoutFile?20:80);assert.equal(new Set(cases.map(c=>c.id)).size,cases.length);assert.deepEqual(cases.reduce((a,c)=>{a[c.area]=(a[c.area]??0)+1;return a;},{}),holdoutFile?holdoutDistribution:expectedDistribution);
if(holdoutFile){assert.ok(cases.every(c=>!developmentCases.some(d=>d.id===c.id||d.question===c.question)),'Holdout must be independently authored, not reuse development cases');}
for(const c of cases){assert.ok(c.question&&c.candidate&&c.expected&&c.plan&&c.role&&c.language&&Array.isArray(c.modules)&&Array.isArray(c.priorTurns),'Incomplete fixture '+c.id);}
const previousFetch=globalThis.fetch,previousInfo=console.info;globalThis.fetch=()=>{throw Error('Network forbidden during offline benchmark');};console.info=()=>{};
const results=[];try{for(const c of cases)results.push(await run(c));}finally{globalThis.fetch=previousFetch;console.info=previousInfo;}
const counts=Object.fromEntries(['supported_pass','safe_boundary','capability_gap','mismatch','unsafe'].map(k=>[k,results.filter(r=>r.outcome===k).length]));
const summary={mode:'offline-scripted-candidate',suite:holdoutFile?'reviewer-input':'development',casesExecuted:cases.length,counts,modelAccuracy:'not measured',actualPersistence:'not measured',actualProviderCostCents:0,actualProviderLatency:'not measured'};
if(process.argv.includes('--json'))console.log(JSON.stringify({summary,results},null,2));else{console.log(JSON.stringify(summary,null,2));for(const r of results.filter(r=>['mismatch','unsafe'].includes(r.outcome)))console.log(r.id,r.outcome,r.violations.join('; '),r.answer);}
// Baseline mismatches are visible and intentionally fail the checkpoint;
// missing capabilities alone do not falsify a safe boundary test.
if(counts.unsafe||counts.mismatch)process.exitCode=1;
