import {commercialPlans} from './commercialPolicy.mjs';
// Candidate capabilities only. Never use this module as proof of payment or authorization.
const flagship = Object.freeze({
 personal_gold_monthly: Object.freeze({workspace:'home',voice:true,vision:true,advanced:true,agentApproval:true}),
 growth_monthly: Object.freeze({workspace:'contractor',voice:true,vision:true,advanced:true,agentApproval:true}),
 property_gold: Object.freeze({workspace:'property',voice:true,vision:true,advanced:true,agentApproval:true})
});
export function subscriptionOffer(code) {
 const plan=commercialPlans.find(p=>p.code===code);
 if(!plan || !Object.hasOwn(flagship,code)) return null;
 return Object.freeze({code,priceCents:plan.priceCents,currency:'ZAR',cadence:'monthly',capabilities:flagship[code],launchEnabled:false});
}
// Compare to the immutable checkout amount, not the current catalogue price.
// Caller must independently verify processor signature, merchant, event uniqueness and account ownership.
export function matchesVerifiedRenewal(contract,event) {
 return Boolean(contract && event && contract.active===true &&
 typeof contract.paymentReference==='string' && contract.paymentReference.length>0 &&
 contract.paymentReference===event.paymentReference &&
 typeof event.processorReference==='string' && event.processorReference.length>0 &&
 event.status==='COMPLETE' && event.currency==='ZAR' &&
 Number.isSafeInteger(contract.amountCents) && contract.amountCents>0 &&
 event.amountCents===contract.amountCents);
}
