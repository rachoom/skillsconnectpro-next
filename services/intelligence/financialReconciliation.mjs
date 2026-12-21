import {aiAllocation} from './commercialPolicy.mjs';
export const goalCents=100_000_000;
export const goalDate='2027-06-15';
export const fields=['gross_collected','fees','refunds','taxes','outstanding_obligations','founding_capital','supplier_ai','other_costs'];
export function moneyInput(value){
 if(typeof value!=='string'||!/^\d{1,9}(\.\d{1,2})?$/.test(value))throw new RangeError('Enter valid nonnegative Rand amounts');
 const n=Math.round(Number(value)*100);
 if(!Number.isSafeInteger(n))throw new RangeError('Invalid amount');
 return n;
}
/** @param {Record<string, unknown>} row @param {number|null} ledgerEstimate */
export function calculateFinancialMonth(row,ledgerEstimate=null){
 const v=Object.fromEntries(fields.map(k=>[k,Number(row[k+'_cents'])]));
 if(Object.values(v).some(n=>!Number.isSafeInteger(n)||n<0))throw new RangeError('Invalid financial record');
 const net=v.gross_collected-v.fees-v.refunds-v.taxes;
 const eligible=Math.max(0,net-v.outstanding_obligations);
 return {...v,net,eligible,...aiAllocation(eligible),
  contributionAfterRecordedCosts:net-v.supplier_ai-v.other_costs,
  availableAfterObligations:net-v.outstanding_obligations-v.supplier_ai-v.other_costs,
  aiVariance:ledgerEstimate===null?null:v.supplier_ai-ledgerEstimate};
}
