/** The workspace records totals per maintenance request, not individual invoices. */
function cents(value){
 if(value===null||value===undefined||value==='')return 0;
 const n=Number(value);return Number.isFinite(n)&&n>0?Math.round(n*100):0;
}
/** @param {{invoice_cost?:unknown,recorded_payment?:unknown}} request */
export function businessRequestFinance(request){
 const invoiced=cents(request.invoice_cost),paid=cents(request.recorded_payment);
 return {invoiced,paid,outstanding:Math.max(0,invoiced-paid)};
}
/** @template {{invoice_cost?:unknown,recorded_payment?:unknown}} T @param {T[]} requests */
export function businessFinancialSummary(requests){
 const paidRequests=requests.filter(r=>businessRequestFinance(r).paid>0);
 const outstandingRequests=requests.filter(r=>businessRequestFinance(r).outstanding>0);
 const recordedCents=paidRequests.reduce((n,r)=>n+businessRequestFinance(r).paid,0);
 const outstandingCents=outstandingRequests.reduce((n,r)=>n+businessRequestFinance(r).outstanding,0);
 return {paidRequests,outstandingRequests,recordedCents,outstandingCents};
}
