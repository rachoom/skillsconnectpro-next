// Deliberately bounded natural-language commands. No model output can mutate records.
// @param {string} value
const amount = (value, allowZero = false) => {
  const [whole, fraction = ''] = value.replaceAll(',', '').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && (allowZero ? cents >= 0 : cents > 0) && cents <= 99999999999 ? cents : null;
};
const money = 'R\\s*((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?)';
const target = '(.{1,160})';
const charge = '(?:generate|create|post|charge|record)\\s+' + money + '\\s+(?:rent(?: charge)?)';
const payment = '(?:record|log)\\s+' + money + '\\s+(?:received|rent payment|payment received|payment)';
const otherPayment = '(?:record|log)\\s+(?:a\\s+)?(?:rent(?:al)? payment|payment)\\s+of\\s+' + money;
const start = '^(?:thabo,?\\s+)?(?:please\\s+)?';
const end = '[.!]?$';
const combined = new RegExp(start + charge + ',?\\s*(?:and\\s+)?' + payment + '(?:\\s+and\\s+(?:see|show)\\s+' + money + '\\s+outstanding)?[.!]?\\s+for\\s+' + target + end, 'i');
const onlyCharge = new RegExp(start + charge + '\\s+for\\s+' + target + end, 'i');
const onlyPayment = new RegExp(start + '(?:' + payment + '|' + otherPayment + ')\\s+for\\s+' + target + end, 'i');
const name = value => value.trim().replace(/[.!]$/, '').trim();
export const rentExamples = 'Try “Generate R5,000 rent, record R2,000 received and see R3,000 outstanding. For Example Tenant” or “Record a rental payment of R2,000 for Example Tenant”. Dates default to this month and today in South Africa; review them before confirming.';
/** @param {string} question @returns {{status:"read"|"clarify"}|{status:"action",rent:number,receipt:number,expected:number|null,target:string}} */
export function parseRentAction(question) {
  const q = question.trim().replace(/\s+/g, ' ');
  let m = q.match(combined);
  if (m) {
    const rent = amount(m[1]), receipt = amount(m[2]), expected = m[3] ? amount(m[3], true) : null;
    if (!rent || !receipt || (m[3] && expected === null)) return {status:'clarify'};
    return {status:'action', rent, receipt, expected, target:name(m[4])};
  }
  m = q.match(onlyCharge);
  if (m) {
    const rent = amount(m[1]);
    return rent ? {status:'action',rent,receipt:0,expected:null,target:name(m[2])} : {status:'clarify'};
  }
  m = q.match(onlyPayment);
  if (m) {
    const receipt = amount(m[1] ?? m[2]);
    return receipt ? {status:'action',rent:0,receipt,expected:null,target:name(m[3])} : {status:'clarify'};
  }
  // Action-like instructions must not fall through to a misleading read answer.
  if (/\b(generate|create|post|charge|record|log|add|submit|pay|update|change|mark|reverse|adjust|make|set|credit|refund|delete|remove|send|approve|schedule)\b/i.test(q) &&
      /\b(rent|rental|received|payment|paid|ledger|balance|outstanding|arrears|receipt)\b/i.test(q)) return {status:'clarify'};
  return {status:'read'};
}
/** @param {{tenancies:any[],tenants:any[],units:any[],sites:any[]}} d @param {string} targetName @param {string} date */
export function resolveRentTenancy(d,targetName,date) {
  const norm = s => String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-ZA');
  const target = norm(targetName.replace(/^the tenant in\s+/i,''));
  const candidates=d.tenancies.filter(t=>t.starts_on<=date && (!t.ends_on||t.ends_on>=date)).flatMap(t=>{
    const tenant=d.tenants.find(n=>n.id===t.tenant_id),unit=d.units.find(u=>u.id===t.unit_id && !u.archived_at);
    const site=d.sites.find(s=>s.id===unit?.site_id && !s.archived_at);
    if(!tenant||!unit||!site)return [];
    const aliases=[tenant.name,unit.name,site.name+' / '+unit.name,tenant.name+' / '+site.name+' / '+unit.name];
    return aliases.some(x=>norm(x)===target) ? [t.id] : [];
  });
  return candidates.length===1?{id:candidates[0]}:{error:candidates.length?'More than one active tenancy matches. Use the exact property / unit or tenant / property / unit.':'No exact active tenancy matches. Use the tenant’s full recorded name or exact property / unit.'};
}
