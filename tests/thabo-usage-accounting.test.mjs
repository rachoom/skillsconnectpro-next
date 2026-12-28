import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as module from 'node:module';

const src=readFileSync(new URL('../services/aiUsageGuard.ts',import.meta.url),'utf8');
const code=module.stripTypeScriptTypes?module.stripTypeScriptTypes(src):
 (await import('typescript')).transpile(src,{module:99,target:9});
const guard=new Function('getSupabaseAdmin','process','console',code
 .replace(/import\s*\{[^}]+\}\s*from\s*['"][^'"]+['"];?/g,'')
 .replace(/export\s+/g,'')+';return {estimatedCents,settleAiUsage,releaseAiUsage}');
const load=(rpc,rate=20)=>guard(()=>({rpc}),{env:{AI_COST_ZAR_PER_USD:String(rate)}},{error:()=>{}});
const usageMetadata={promptTokenCount:2000,candidatesTokenCount:400,thoughtsTokenCount:200,totalTokenCount:2600};
const response={usageMetadata};
const model='gemini-3.8-flash';

test('Astra – price thinking, preserve overages and handle invalid token reports conservatively',()=>{
 for(const rate of [20,-2,0,NaN]){
  const {estimatedCents}=load(null,rate);
  assert.deepEqual(estimatedCents(model,response,10),{cents:15,input:2000,output:600});
  assert.equal(estimatedCents('gemini-3.6-flash',response,100).cents,8);
  for(const partial of [{},{totalTokenCount:5300},{...usageMetadata,thoughtsTokenCount:-1},{...usageMetadata,totalTokenCount:9999},{...usageMetadata,candidatesTokenCount:'100'}]){
   assert.equal(estimatedCents(model,{usageMetadata:partial},250).cents,250);
  }
 }
});

test('Astra – settle once, require positive acknowledgement, never release after a billable attempt',async()=>{
 for(const reply of [{data:true},{data:false},{error:{code:'42883'}},{data:null},null]){
  const calls=[];
  const {settleAiUsage,releaseAiUsage}=load(async (...args)=>{
   calls.push(args);if(!reply)throw Error('lost reply');return reply;
  });
  const reservation={id:'fake',reserveCents:250,settled:false};
  const settle=()=>settleAiUsage(reservation,model,response);
  assert.deepEqual(await Promise.all([settle(),settle()]),[reply?.data===true,false]);
  await releaseAiUsage(reservation);
  assert.deepEqual(calls,[['settle_ai_usage',{p_reservation_id:'fake',p_settled_cents:15,p_input_tokens:2000,p_output_tokens:600,p_model:model}]]);
 }
});
