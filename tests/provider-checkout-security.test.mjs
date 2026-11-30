import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
function route({user=null,linked=null,env={}}={}) {
 let inserted;
 const role={select:()=>role,eq:()=>role,maybeSingle:async()=>({data:linked?{linked_artisan_id:linked}:null,error:null})};
 const db={select:()=>db,eq:()=>db,maybeSingle:async()=>({data:{id:linked,first_name:'Test',last_name:'Provider'}}),insert:async v=>{inserted=v;return {error:null}}};
 const mocks={'next/server':{NextResponse:Response},'@/app/provider-plans/planCatalog':{getProviderPlan:()=>({name:'Starter',price:'R49',kind:'subscription',code:'starter_monthly'})},'@/services/publicRequestGuard':{enforcePublicRequestLimit:async()=>null,publicRequestError:()=>null,readBoundedJson:r=>r.json()},'@/services/payments/payfast':{getPayfastConfig:()=>({mode:'sandbox',processUrl:'https://sandbox.payfast.co.za/eng/process'}),normalisePayfastFields:f=>f,payfastSignature:()=> 'sig'},'@/services/supabaseAdmin':{getSupabaseAdmin:()=>({from:()=>db})},'@/services/supabase/server':{getAuthenticatedAccount:async()=>({user,supabase:{from:()=>role}})}};
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(new URL('../app/api/payments/payfast/checkout/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,URL,process:{env},console,require:n=>mocks[n]??require(n)});
 return {post:(body,origin='https://example.test')=>module.exports.POST(new Request('https://example.test/api/payments/payfast/checkout',{method:'POST',headers:{origin,host:'example.test'},body:JSON.stringify(body)})),inserted:()=>inserted};
}
test('provider checkout rejects anonymous and unlinked accounts',async()=>{assert.equal((await route().post({providerId:7})).status,401);assert.equal((await route({user:{id:'u'}}).post({providerId:7})).status,403);});
test('verified provider checkout cannot be reassigned by client input',async()=>{const r=route({user:{id:'u'},linked:7});assert.equal((await r.post({providerId:8})).status,403);assert.equal(r.inserted(),undefined);const response=await r.post({providerId:7,providerIdentity:'other',amount:1});assert.equal(response.status,200);assert.equal(r.inserted().provider_id,7);assert.equal(r.inserted().amount_cents,4900);});
test('provider checkout rejects cross-origin requests and sandbox returns to preview',async()=>{const r=route({user:{id:'u'},linked:7,env:{VERCEL_ENV:'preview',VERCEL_BRANCH_URL:'preview.example.test'}});assert.equal((await r.post({},'https://other.test')).status,403);const res=await r.post({});assert.equal(res.status,200);const payload=await res.json();assert.equal(new URL(payload.fields.return_url).hostname,'preview.example.test');assert.equal(new URL(payload.fields.notify_url).hostname,'preview.example.test');});
