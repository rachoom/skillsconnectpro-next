import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as module from 'node:module';
const source=readFileSync(new URL('../services/propertyThaboDelivery.ts',import.meta.url),'utf8');
const code=module.stripTypeScriptTypes?module.stripTypeScriptTypes(source):(await import('typescript')).transpile(source,{module:99,target:9});
const instantiate=new Function('deps','process','fetch',code.replace(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?/g,(_,n,p)=>'const {'+n+'}=deps['+JSON.stringify(p)+'];').replace(/export\s+/g,'')+';return dispatchReviewedWorkflow');
const org='org',actor='owner',proposal='reviewed',token='a'.repeat(43);
function runner({flag=true,configured=true,purpose='ext_booking',failure=false}={}){
 const rpc=[],sent=[],emails=[];
 const email=purpose==='ext_statement';
 const row={id:'outbound-id',organisation_id:org,purpose,recipient:email?'verified@example.invalid':'27100001001',channel:email?'email':'whatsapp',subject:'Reviewed statement',body:'Exact reviewed content',params:purpose==='ext_booking'?['Alpha','Repair at Site','2027-01-05',token]:['Alpha','Exact reviewed quote request']};
 let claimed=false;
 const fn=instantiate({
 './supabaseAdmin':{getSupabaseAdmin:()=>({rpc:async(n,a)=>{rpc.push([n,a]);if(n==='pm_thabo_claim_outbox'){const result=claimed?[]:[row];claimed=true;return {data:result};}return {data:true};}})},
 './marketplace/metaWhatsApp':{bodyComponent:p=>p,getMetaWhatsAppConfiguration:()=>configured?{stub:true}:null,publicMarketplaceUrl:()=> 'https://scp.example.invalid',sendMetaWhatsAppTemplate:async p=>{sent.push(p);if(failure)throw Error('timeout');return {status:'sent',externalMessageId:'fake-provider-id'};}}
 },{env:{THABO_OUTBOUND_DELIVERY_ENABLED:flag?'true':'false',META_WHATSAPP_BOOKING_TEMPLATE_NAME:configured?'approved_booking':undefined,META_WHATSAPP_BOOKING_TEMPLATE_LANGUAGE:'en',THABO_QUOTE_REQUEST_TEMPLATE:'approved_quote',THABO_WHATSAPP_TEMPLATE_LANGUAGE:'en',RESEND_API_KEY:configured?'fake-not-a-key':undefined,THABO_STATEMENT_FROM_EMAIL:'scp@example.invalid'}},async(url,opts)=>{emails.push([url,opts]);if(failure)throw Error('timeout');return Response.json({id:'fake-email-id'});});
 return {fn,rpc,sent,emails,purpose};
}
test('outbound flag and configuration are default-deny and never claim an unconfigured message',async()=>{
 for(const options of [{flag:false},{configured:false},{configured:false,purpose:'ext_statement'}]){
  const r=runner(options);await r.fn(org,actor,proposal,r.purpose);assert.deepEqual(r.rpc,[]);assert.deepEqual(r.sent,[]);assert.deepEqual(r.emails,[]);
 }
});
test('confirmed booking link matches existing response token contract, provider acknowledgement and no resend',async()=>{
 const r=runner();await r.fn(org,actor,proposal,r.purpose);await r.fn(org,actor,proposal,r.purpose);
 assert.equal(r.sent.length,1);assert.equal(r.sent[0].components[0][3],'https://scp.example.invalid/business/booking/'+token);
 assert.equal(r.sent[0].to,'27100001001');assert.deepEqual(r.rpc[1],['pm_thabo_finish_delivery',{p_org:org,p_id:'outbound-id',p_state:'submitted',p_provider_id:'fake-provider-id'}]);
});
test('verified statement email uses exact reviewed content and idempotency key; no provider call twice',async()=>{
 const r=runner({purpose:'ext_statement'});await r.fn(org,actor,proposal,r.purpose);await r.fn(org,actor,proposal,r.purpose);
 assert.equal(r.emails.length,1);const [url,opts]=r.emails[0];assert.equal(url,'https://api.resend.com/emails');assert.equal(opts.headers['Idempotency-Key'],'scp-thabo-outbound-id');assert.deepEqual(JSON.parse(opts.body),{from:'scp@example.invalid',to:['verified@example.invalid'],subject:'Reviewed statement',text:'Exact reviewed content'});
 assert.equal(r.rpc[1][1].p_state,'submitted');
});
test('ambiguous provider timeout marked unknown, replay cannot send again',async()=>{
 const r=runner({failure:true,purpose:'ext_quote_request'});await r.fn(org,actor,proposal,r.purpose);await r.fn(org,actor,proposal,r.purpose);
 assert.equal(r.sent.length,1);assert.equal(r.rpc[1][1].p_state,'unknown');assert.equal(r.rpc[1][1].p_provider_id,null);
});
