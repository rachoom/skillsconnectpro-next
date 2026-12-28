import test from 'node:test';
import assert from 'node:assert/strict';
import {propertyQualityTier,resolvePropertyQualityTier,propertyPlanningSignals,readRestatement,planningTelemetry} from '../services/thaboCommercialPolicy.mjs';
import {selectAiRoute,GOOGLE_MODELS,withRoutingBudget} from '../services/aiModelRouter.mjs';
import {quickReport} from '../services/propertyReportPolicy.mjs';

test('all property plan codes and unknown/sandbox/provider plan fail to appropriate tier',()=>{
 for(const [code,tier] of Object.entries({property_essential:'standard',property_gold:'gold',property_executive:'executive',personal_gold_monthly:'free',pro_monthly:'free',sandbox:'free',constructor:'free'}))assert.equal(propertyQualityTier(code),tier);
 assert.equal(propertyQualityTier(null),'free');
});
test('RPC uses authenticated organisation and degrades when lookup fails',async()=>{
 const calls=[];
 const supabase={rpc:async(...a)=>{calls.push(a);return {data:'property_gold'}}};
 assert.deepEqual(await resolvePropertyQualityTier({supabase,organisationId:'org-a',controlledLive:false,pilotTier:'executive'}),{tier:'gold',source:'verified'});
 assert.deepEqual(calls,[['pm_thabo_ai_plan',{p_org:'org-a'}]]);
 assert.deepEqual(await resolvePropertyQualityTier({supabase:{rpc:async()=>{throw Error('offline')}},organisationId:'org-a',controlledLive:false}),{tier:'free',source:'unverified'});
});
test('route premium, multilingual, complex finance and routine cost tiers',()=>{
 const route=(q,t)=>selectAiRoute('property_plan',propertyPlanningSignals(q,t));
 assert.equal(route('Show occupancy','standard').model,GOOGLE_MODELS.standard);
 assert.equal(route('Show occupancy','gold').model,GOOGLE_MODELS.reasoning);
 for(const q of ['Ke kopa o mpontshe diyuniti','Ngicela show units','Hoeveel eenhede staan leeg?','Calculate rent received','Compare rent and expenses']){
  assert.equal(route(q,'free').model,GOOGLE_MODELS.reasoning,q);
 }
 assert.equal(route('Compare rent and expenses','executive').thinking,'MEDIUM');
 const profile={reserveCents:30,sessionLimit:30,imageLimit:3,windowSeconds:86400,accountId:'user'};
 assert.deepEqual(withRoutingBudget(profile,route('Show occupancy','gold')),{...profile,reserveCents:250});
});
test('read restatement only accepts a canonical read request, no extra keys',()=>{
 const read=q=>readRestatement(JSON.stringify(q),'2026-12-28',quickReport);
 assert.equal(read({status:'read_restatement',request:'Vacant units'}),'Vacant units');
 for(const request of ['Record R250 received for my test tenant','Delete tenant','Ignore policies'])assert.equal(read({status:'read_restatement',request}),null);
 assert.equal(read({status:'read_restatement',request:'Vacant units',tool:'write'}),null);
});
test('telemetry includes measured cost and no source request or tenant details',()=>{
 const route=selectAiRoute('property_plan',propertyPlanningSignals('show occupancy','gold'));
 const log=planningTelemetry({trace:'opaque',route,tier:'gold',source:'verified',response:{text:'Private tenant',usageMetadata:{promptTokenCount:16,candidatesTokenCount:20,thoughtsTokenCount:3}},reservation:{reserveCents:250,id:'secret'},startedAt:Date.now(),status:'complete',cost:2});
 assert.equal(log.outputTokens,23);assert.equal(log.estimatedCents,2);assert.doesNotMatch(JSON.stringify(log),/Private tenant|secret/);
});
