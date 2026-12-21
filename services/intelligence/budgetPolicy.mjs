export const hardBudgetCents = 50_000;
export const budgetThresholds = [80,90,100];
export function configuredBudget(raw) {
 const n=Number(raw ?? hardBudgetCents);
 return Number.isFinite(n) ? Math.min(hardBudgetCents,Math.max(100,Math.round(n))) : hardBudgetCents;
}
export function monthInSouthAfrica(date=new Date()) {
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit'}).formatToParts(date);
 return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value+'-01';
}
export function budgetStatus(settled,reserved,budget) {
 if (![settled,reserved,budget].every(Number.isSafeInteger)||settled<0||reserved<0||budget<100||budget>hardBudgetCents) throw new RangeError('Invalid budget ledger');
 const used=settled+reserved;
 const reached=budgetThresholds.filter(t=>used*100>=budget*t);
 return {used,remaining:Math.max(0,budget-used),overage:Math.max(0,used-budget),threshold:reached.at(-1)??0};
}
export function budgetRequestCents(value,budget) {
 if (typeof value!=='string'||!/^\d{1,5}(\.\d{1,2})?$/.test(value)) throw new RangeError('Enter a ZAR amount');
 const cents=Math.round(Number(value)*100);
 if (!Number.isSafeInteger(cents)||cents<=budget||cents>10_000_000) throw new RangeError('Requested budget must exceed current budget and be at most R100,000');
 return cents;
}
