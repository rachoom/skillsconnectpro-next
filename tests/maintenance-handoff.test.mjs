import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {maintenanceContractorSelection} from '../services/maintenanceContractorSelection.mjs';

const require=createRequire(import.meta.url);
const id='00000000-0000-4000-8000-000000000001';
function load(file,dependencies={}) {
  const code=ts.transpileModule(readFileSync(new URL('../'+file,import.meta.url),'utf8'),{
    fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}
  }).outputText;
  const exports={};
  runInNewContext(code,{exports,URL,require:name=>Object.hasOwn(dependencies,name)?dependencies[name]:require(name)});
  return exports;
}

test('quoted amount is validated before calling the records RPC',async()=>{
  const calls=[];
  const {POST}=load('app/api/business/records/route.ts',{
    'next/server':{NextResponse:Response},
    '@/services/publicRequestGuard':{readBoundedJson:req=>req.json()},
    '@/services/maintenanceContractorSelection.mjs':{},
    '@/services/supabase/server':{getAuthenticatedAccount:async()=>({user:{id},supabase:{
      rpc:async(name,args)=>{calls.push([name,args.p_amount]);return {data:id};}
    }})}
  });
  const send=amount=>POST(new Request('https://qa.invalid/api/business/records',{method:'POST',
    body:JSON.stringify({action:'record_quote',requestId:id,organisationId:id,contractorName:'QA Plumbing',amount})}));
  for(const invalid of [null,'',false,'825.509',825.509,'1e2',-1])assert.equal((await send(invalid)).status,400);
  assert.equal(calls.length,0);
  assert.equal((await send('825.50')).status,200);
  assert.deepEqual(calls,[['business_record_quote',825.50]]);
});

test('provider form requires confirmation and submits integer cents to the exchange',async()=>{
  const calls=[];
  const {exchangeAction}=load('components/maintenance/action.ts',{
    '@/services/supabase/server':{},
    '@/services/providerBusinessAccess':{requireProviderBusinessAccount:async()=>({user:{id},supabase:{
      rpc:async(name,args)=>{calls.push([name,args]);return {data:id};}
    }})}
  });
  const f=new FormData();
  for(const [k,v] of Object.entries({action:'offer',id,materials:'125,50',labour:'700',travel:'0'}))f.set(k,v);
  assert.ok((await exchangeAction(f)).error);
  f.set('confirm','yes');f.set('labour','700.001');
  assert.ok((await exchangeAction(f)).error);
  assert.equal(calls.length,0);
  f.set('labour','700');
  assert.equal((await exchangeAction(f)).error,null);
  assert.equal(calls.length,1);
  const [[name,args]]=calls;
  assert.equal(name,'maintenance_exchange_action');
  assert.equal(args.p_confirm,true);
  assert.deepEqual({...args.p_details},{materials:12550,labour:70000,travel:0,terms:''});
});

test('rendered inbox presents the right action for each side of the repair',()=>{
  const {Exchange}=load('components/maintenance/Exchange.tsx',{
    'next/link':{default:'a'},'next/navigation':{useRouter:()=>({})},'./action':{}
  });
  function screen(status,providerView=false,review=false){
    return renderToStaticMarkup(createElement(Exchange,{providerView,review,items:[
      {id,provider:'QA Plumbing',organisation:'QA Court',scope:'Synthetic tap repair',status,
       canSendInvoice:true,invoiceNumber:'QA-1',invoiceDate:'2027-01-11',total:82550}
    ]}));
  }
  assert.match(screen('approved'),/Review the invoice before closing/);
  assert.match(screen('approved',true),/Send invoice for review/);
  assert.doesNotMatch(screen('invoice submitted'),/Record reviewed invoice/);
  assert.match(screen('invoice submitted',false,true),/Record reviewed invoice/);
  for(const status of ['closed','cancelled']){
    const markup=screen(status,true);
    assert.match(markup,/QA-1/);
    assert.doesNotMatch(markup,/<form|Prepare invoice|Open job/);
  }
});

test('an existing tenant request can select a provider without sending an invitation',async()=>{
 const calls=[];
 const {POST}=load('app/api/business/records/route.ts',{
    'next/server':{NextResponse:Response},
    '@/services/publicRequestGuard':{readBoundedJson:req=>req.json()},
    '@/services/maintenanceContractorSelection.mjs':{maintenanceContractorSelection},
    '@/services/supabase/server':{getAuthenticatedAccount:async()=>({user:{id},supabase:{
      rpc:async(name,args)=>{calls.push([name,{...args}]);return {data:null};}
    }})}
 });
 const send=selection=>POST(new Request('https://qa.invalid/api/business/records',{method:'POST',
    body:JSON.stringify({action:'select_contractor',requestId:id,organisationId:id,...selection})}));
 assert.equal((await send({contractorSource:'none'})).status,400);
 assert.equal((await send({contractorSource:'scp',scpProviderId:'42',ownContractorId:id})).status,400);
 assert.equal(calls.length,0);
 assert.equal((await send({contractorSource:'scp',scpProviderId:'42'})).status,200);
 assert.deepEqual(calls,[['business_select_request_contractor',{p_org:id,p_request:id,p_contractor:null,p_provider:42}]]);
});

test('an agreed SCP visit requires explicit confirmation and uses the scoped RPC only',async()=>{
  const calls=[];
  const {POST}=load('app/api/business/records/route.ts',{
    'next/server':{NextResponse:Response},
    '@/services/publicRequestGuard':{readBoundedJson:req=>req.json()},
    '@/services/maintenanceContractorSelection.mjs':{},
    '@/services/supabase/server':{getAuthenticatedAccount:async()=>({user:{id},supabase:{
      rpc:async(name,args)=>{calls.push([name,{...args}]);return {data:id};}
    }})}
  });
  const send=(confirm,visitDate)=>POST(new Request('https://qa.invalid/api/business/records',{method:'POST',
    body:JSON.stringify({action:'agreed_visit',organisationId:id,requestId:id,providerId:42,confirm,visitDate})}));
  assert.equal((await send(false,'2027-01-11')).status,400);
  assert.equal((await send(true,'2027-02-30')).status,400);
  assert.equal(calls.length,0);
  assert.equal((await send(true,'2027-01-11')).status,200);
  assert.deepEqual(calls,[['business_record_agreed_visit',{p_org:id,p_request:id,p_provider:42,p_day:'2027-01-11',p_confirm:true}]]);
});

test('approved SCP work offers an agreed visit instead of private contractor confirmation',()=>{
  const {BookingPanel}=load('app/business/workspace/requests/[id]/booking-panel.tsx',{
    'next/navigation':{useRouter:()=>({})}, 'next/link':{default:'a'},
    '../../workspace.module.css':{default:{}}, '../../business-record-tile':{BusinessRecordTile:()=>null},
    '@/services/businessProviderBooking.mjs':{businessProviderBookingHref:()=>'/visit',businessProviderDirectoryHref:()=>'/directory'},
    '@/services/businessBookingDate.mjs':{businessToday:()=>'2027-01-11'}
  });
  const render=(linkedApproval,canManage=true)=>renderToStaticMarkup(createElement(BookingPanel,{
    organisationId:id, requestId:id, contractors:[], bookings:[], preferredProviderId:42,
    preferredProviderName:'QA Plumbing',canManage,linkedApproval,
  }));
  assert.match(render(true),/Record agreed SCP visit/);
  assert.doesNotMatch(render(true),/Already Confirmed|Send Booking Request/);
  assert.match(render(false),/Already Confirmed/);
  assert.doesNotMatch(render(true,false),/Record agreed SCP visit|<form/);
});

test('the manager sees why completion is blocked until the provider finishes',()=>{
  const {RequestActions}=load('app/business/workspace/requests/[id]/request-actions.tsx',{
    'next/navigation':{useRouter:()=>({})}, '../../workspace.module.css':{default:{}},
    '../../workspace':{RecordForm:()=>null}
  });
  const render=waitingForProvider=>renderToStaticMarkup(createElement(RequestActions,{
    organisationId:id, requestId:id, role:'manager', waitingForProvider
  }));
  assert.match(render(true),/approved provider marks the job completed/);
  assert.match(render(true),/<button[^>]*disabled[^>]*>Completed<\/button>/);
  assert.doesNotMatch(render(false),/<button[^>]*disabled[^>]*>Completed<\/button>/);
});
