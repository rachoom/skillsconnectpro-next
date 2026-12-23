// Test actual route handlers with synthetic accounts. Neither fetch nor the database leaves this process.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {getUpcomingPlan} from '../services/publicPlanOffers.mjs';

const require=createRequire(import.meta.url);
const origin='https://qa.example.invalid';
const env={VERCEL_ENV:'preview',SCP_COMMERCIAL_SANDBOX_ENABLED:'true',SCP_COMMERCIAL_STAGING_PROJECT_REF:'synthetic',
  SCP_COMMERCIAL_SANDBOX_URL:origin,PAYFAST_MODE:'sandbox',PAYFAST_MERCHANT_ID:'synthetic',PAYFAST_MERCHANT_KEY:'qa',PAYFAST_PASSPHRASE:'testonly'};
const imports={'next/server':{NextResponse:Response},'server-only':{},
  '@/services/publicPlanOffers.mjs':{getUpcomingPlan},
  '@/services/supabase/config':{getSupabasePublicConfig:()=>({url:'https://synthetic.supabase.co'})},
  '@/services/publicRequestGuard':{readBoundedJson:r=>r.json(),publicRequestError:()=>null,enforcePublicRequestLimit:async()=>null}};
let external=async()=>{throw new Error('Unexpected request')};
function load(path){
 const {outputText}=ts.transpileModule(readFileSync(new URL('../'+path,import.meta.url),'utf8'),
    {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
 const exports={};
 vm.runInNewContext(outputText,{exports,URL,URLSearchParams,AbortSignal,process:{env},fetch:(...args)=>external(...args),
  require:key=>Object.hasOwn(imports,key)?imports[key]:require(key)});
 return exports;
}
const pf=imports['@/services/payments/payfast']=load('services/payments/payfast.ts');
const sandbox=imports['@/services/payments/commercialSandbox']=load('services/payments/commercialSandbox.ts');
const route=name=>load('app/api/payments/payfast/commercial-'+name+'/route.ts').POST;
const req=body=>new Request(origin+'/test',{method:'POST',headers:{origin},body:JSON.stringify(body)});
test('sandbox isolation and callback origin',()=>{
 assert.equal(sandbox.commercialSandboxConfig().baseUrl,origin);
 for(const [key,value] of Object.entries({VERCEL_ENV:'production',PAYFAST_MODE:'live',SUPABASE_URL:'https://other.supabase.co',SCP_COMMERCIAL_SANDBOX_ENABLED:'false'})){
  const prev=env[key];env[key]=value;
  assert.equal(sandbox.commercialSandboxConfig(),null);
  env[key]=prev;
 }
});
test('synthetic recurring checkout selects authorised owner and exact approved prices',async()=>{
 let current=null,role='viewer';
 const saved=[];
 const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{role}})};
 imports['@/services/supabase/server']={getAuthenticatedAccount:async()=>({user:current,supabase:{from:()=>q}})};
 imports['@/services/supabaseAdmin']={getSupabaseAdmin:()=>({from:()=>({insert:async row=>{saved.push(row);return {error:null}}})})};
 const post=route('checkout');
 const organisationId='11111111-1111-4111-8111-111111111111';
 assert.equal((await post(req({plan:'personal_gold_monthly'}))).status,401);
 current={id:'test',name:'Test Account',email:'qa@example.invalid'};
 assert.equal((await post(req({plan:'property_gold',organisationId,expectedCents:39900}))).status,403);
 assert.equal(saved.length,0);
 role='owner';
 assert.equal((await post(req({plan:'property_gold',organisationId,expectedCents:1}))).status,409);
 for(const [plan,amount] of [['personal_gold_monthly',69],['property_essential',199],['property_gold',399],['property_executive',799]]){
  const r=await post(req({plan,organisationId,expectedCents:amount*100}));
  assert.equal(r.status,200);
  const {paymentUrl,fields}=await r.json();
  assert.equal(new URL(paymentUrl).hostname,'sandbox.payfast.co.za');
  assert.equal(fields.amount,amount.toFixed(2));
  assert.equal(fields.recurring_amount,fields.amount);
  assert.equal(fields.notify_url,origin+'/api/payments/payfast/commercial-itn');
  assert.equal(saved.at(-1).amount_cents,amount*100);
  assert.equal(saved.at(-1).reference,fields.m_payment_id);
 }
});
test('callback requires independent validation and handles completed, failed and cancelled events',async()=>{
 const writes=[];
 imports['@/services/supabaseAdmin']={getSupabaseAdmin:()=>({rpc:async(name,args)=>{writes.push({name,args});return {error:null}}})};
 const post=route('itn');
 let valid=false;
 external=async(url,opts)=>{
   assert.equal(url,'https://sandbox.payfast.co.za/eng/query/validate');
   assert.equal(opts.method,'POST');
   return new Response(valid?'VALID':'INVALID');
 };
 const notify=status=>{
  const f={merchant_id:env.PAYFAST_MERCHANT_ID,m_payment_id:'00000000-0000-4000-8000-000000000001',pf_payment_id:'synthetic-'+status,payment_status:status,
    amount_gross:'399.00',amount_fee:'-1.00',amount_net:'398.00'};
  return post(new Request(origin,{method:'POST',body:new URLSearchParams({...f,signature:pf.payfastSignature(f,env.PAYFAST_PASSPHRASE)})}));
 };
 assert.equal((await notify('COMPLETE')).status,400);
 assert.equal(writes.length,0);
 valid=true;
 for(const status of ['COMPLETE','FAILED','CANCELLED']){
  assert.equal((await notify(status)).status,200);
  assert.equal(writes.at(-1).name,'scp_apply_recurring_sandbox_payment');
  assert.equal(writes.at(-1).args.p_status,status);
  assert.equal(writes.at(-1).args.p_net,39800);
 }
});
test('preview preflight reports only sandbox readiness, never credentials',{skip:process.env.VERCEL_ENV!=='preview'},t=>{
 const e=process.env;
 const host=url=>{try{return new URL(url).hostname}catch{return ''}};
 const pub=host(e.NEXT_PUBLIC_SUPABASE_URL);
 const flags={sandboxMode:e.PAYFAST_MODE==='sandbox',credentials:Boolean(e.PAYFAST_MERCHANT_ID&&e.PAYFAST_MERCHANT_KEY&&e.PAYFAST_PASSPHRASE),
  matchingDatabaseOrigins:Boolean(pub)&&pub===host(e.SUPABASE_URL||e.NEXT_PUBLIC_SUPABASE_URL),
  recurringEnabled:e.SCP_COMMERCIAL_SANDBOX_ENABLED==='true',callbackDefined:Boolean(e.SCP_COMMERCIAL_SANDBOX_URL),
  isolatedReference:Boolean(e.SCP_COMMERCIAL_STAGING_PROJECT_REF)&&pub===e.SCP_COMMERCIAL_STAGING_PROJECT_REF+'.supabase.co'};
 t.diagnostic('Sandbox readiness '+JSON.stringify(flags));
});
