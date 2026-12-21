// Approved price catalogue. New checkout quotes only; historical contracts are immutable.
export const commercialPlans = Object.freeze([
 ['free',0,'free',1],['basic_30',3900,'pass',5],['personal_gold_monthly',6900,'monthly',20],['project_pass_90',9900,'pass',15],
 ['starter_monthly',5900,'monthly',10],['growth_monthly',12900,'monthly',40],['pro_monthly',24900,'monthly',100],
 ['property_essential',19900,'monthly',30],['property_gold',39900,'monthly',60],['property_executive',79900,'monthly',200],['enterprise',149900,'monthly',400]
].map(([code,priceCents,cadence,proposedImages])=>Object.freeze({code:String(code),priceCents:Number(priceCents),cadence:String(cadence),proposedImages:Number(proposedImages)})));
export const developerPartnershipPrice = 'negotiated';
export const managedMaintenanceStartingCents = 249900;
export const validationCeilingCents = 50000;
// Apply to verified net collected revenue only, never advertised prices or pending payments.
export function aiAllocation(netCollectedCents) {
 if (!Number.isSafeInteger(netCollectedCents) || netCollectedCents < 0) throw new RangeError('Invalid collected revenue');
 const normalCents = Math.floor(netCollectedCents / 5);
 const protectedCents = Math.floor(netCollectedCents * 0.3);
 return {normalCents,reserveCents:protectedCents-normalCents,protectedCents,validationLimitCents:Math.min(protectedCents,validationCeilingCents)};
}
