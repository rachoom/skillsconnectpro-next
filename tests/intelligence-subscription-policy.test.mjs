import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionOffer,matchesVerifiedRenewal} from '../services/intelligence/subscriptionPolicy.mjs';
test('flagship offers are disabled until activation',()=>{
 for(const [code,price] of [['personal_gold_monthly',6900],['growth_monthly',12900],['property_gold',39900]]) {
 const offer=subscriptionOffer(code);assert.equal(offer.priceCents,price);assert.equal(offer.launchEnabled,false);
 }
 assert.equal(subscriptionOffer('basic_30'),null);
 assert.equal(subscriptionOffer('__proto__'),null);
});
test('renewals honor original contract price and reject mismatches',()=>{
 const contract={active:true,paymentReference:'contract-1',amountCents:4900};
 const event={paymentReference:'contract-1',processorReference:'payment-2',status:'COMPLETE',currency:'ZAR',amountCents:4900};
 assert.equal(matchesVerifiedRenewal(contract,event),true);
 for(const change of [{amountCents:5900},{status:'FAILED'},{currency:'USD'},{processorReference:''},{paymentReference:'other'}]) assert.equal(matchesVerifiedRenewal(contract,{...event,...change}),false);
 assert.equal(matchesVerifiedRenewal({...contract,active:false},event),false);
});
