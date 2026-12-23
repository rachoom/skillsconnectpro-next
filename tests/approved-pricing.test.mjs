import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {planRand} from '../services/planPrices.mjs';
import {PROVIDER_SUBSCRIPTION_PLANS,PROVIDER_LEAD_PACKS} from '../services/marketplace/providerLeadAccessPolicy.js';

const require = createRequire(import.meta.url);
function load(file, overrides) {
  const {outputText} = ts.transpileModule(readFileSync(new URL('../'+file,import.meta.url),'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  const module={exports:{}};
  vm.runInNewContext(outputText,{exports:module.exports,URLSearchParams,URL,process:{env:{}},
    require:name=>Object.hasOwn(overrides,name)?overrides[name]:require(name)});
  return module.exports;
}
const catalog=load('app/provider-plans/planCatalog.ts',{'@/services/planPrices.mjs':{planRand}});
test('approved new prices and unchanged lead credits agree across the catalogue',()=>{
  assert.deepEqual(Object.values(planRand),[59,99,69,59,129,249,199,399,799,1499,2499]);
  for(const item of [...PROVIDER_SUBSCRIPTION_PLANS,...PROVIDER_LEAD_PACKS]){
    assert.equal(catalog.providerPlans.find(p=>p.code===item.code).price,'R'+item.price);
  }
  assert.deepEqual(PROVIDER_LEAD_PACKS.map(p=>p.price),[99,199,399]);
});
test('provider checkout blocks stale prices and uses the reviewed price for initial and recurring amounts',async()=>{
  const payments=[];
  const provider={id:1,first_name:'Synthetic',last_name:'Provider'};
  const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:provider}),insert:async row=>{payments.push(row);return {error:null}}};
  const route=load('app/api/payments/payfast/checkout/route.ts',{
    'next/server':{NextResponse:Response},
    '@/app/provider-plans/planCatalog':catalog,
    '@/services/supabaseAdmin':{getSupabaseAdmin:()=>({from:()=>query})},
    '@/services/publicRequestGuard':{enforcePublicRequestLimit:async()=>null,readBoundedJson:r=>r.json(),publicRequestError:()=>null},
    '@/services/payments/payfast':{getPayfastConfig:()=>({mode:'sandbox'}),normalisePayfastFields:f=>f,payfastSignature:()=>''}
  });
  const post=(plan,expectedPrice)=>route.POST(new Request('https://example.invalid',{method:'POST',body:JSON.stringify({plan,expectedPrice,providerId:1})}));
  for(const old of ['R99',undefined])assert.equal((await post('growth',old)).status,409);
  assert.equal(payments.length,0);
  for(const [plan,price] of [['starter',59],['growth',129],['pro',249],['lead-pack-4',99]]){
    const response=await post(plan,'R'+price);
    assert.equal(response.status,200);
    const {fields}=await response.json();
    assert.equal(fields.amount,price.toFixed(2));
    assert.equal(payments.at(-1).amount_cents,price*100);
    assert.equal(fields.recurring_amount,plan==='lead-pack-4'?undefined:fields.amount);
  }
});
