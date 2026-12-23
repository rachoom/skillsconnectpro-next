import test from 'node:test';
import assert from 'node:assert/strict';
import {planRand} from '../services/planPrices.mjs';
import {homeownerPlanCodes,propertyPlanCodes,getUpcomingPlan,canStartHomeownerCheckout} from '../services/publicPlanOffers.mjs';
import {PROVIDER_SUBSCRIPTION_PLANS} from '../services/marketplace/providerLeadAccessPolicy.js';
test('three primary offers per audience and current approved amounts',()=>{
  assert.deepEqual(homeownerPlanCodes,['free','basic_30','personal_gold_monthly']);
  assert.deepEqual(PROVIDER_SUBSCRIPTION_PLANS.map(p=>p.price),[59,129,249]);
  assert.deepEqual(propertyPlanCodes.map(code=>getUpcomingPlan(code).price),[199,399,799]);
  assert.equal(planRand.basic_30,59);
  assert.equal(getUpcomingPlan('personal_gold_monthly').price,69);
});
test('upcoming plan details lead to real workspaces, never payment initiation',()=>{
  for (const code of [...propertyPlanCodes,'personal_gold_monthly']){
    const offer=getUpcomingPlan(code);
    assert.ok(offer.name&&offer.highlights.length>0);
    assert.equal(offer.workspace,code.startsWith('property_')?'/business/property':'/assistant');
    assert.equal(canStartHomeownerCheckout(code),false);
  }
  assert.equal(getUpcomingPlan('constructor'),null);
  assert.equal(getUpcomingPlan('unknown'),null);
});
test('new homeowner purchases are Basic only; the existing pass is not sold again',()=>{
  for(const plan of ['free','project_pass_90','personal_gold_monthly','property_gold',null])assert.equal(canStartHomeownerCheckout(plan),false);
  assert.equal(canStartHomeownerCheckout('basic_30'),true);
});
