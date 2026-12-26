// Narrow, deterministic first-release command grammar. No model can invent amounts or IDs.
const amount = 'R\\s*((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{2})?)';
const command = new RegExp('^\\s*(?:please\\s+)?generate\\s+'+amount+'\\s+(?:monthly\\s+)?rent,?\\s*(?:and\\s+)?record\\s+'+amount+'\\s+(?:received|payment)(?:\\s+and\\s+see\\s+'+amount+'\\s+outstanding)?[. ,]*\\s+for\\s+([\\p{L}\\p{M}][\\p{L}\\p{M} -]{0,139})[.!]?\\s*$', 'iu');
export function parseRentPayment(question) {
  const match=command.exec(question);
  if (!match) return null;
  const cents=(value)=>Math.round(Number(value.replaceAll(',',''))*100);
  const rent=cents(match[1]), payment=cents(match[2]), expected=match[3] ? cents(match[3]) : null;
  if (![rent,payment].every(n=>Number.isSafeInteger(n)&&n>0&&n<=10000000000) || payment>rent || (expected!==null&&rent-payment!==expected)) return {error:'Check the rent, payment and requested difference. No records were changed.'};
  return {rent,payment,tenant:match[4].trim()};
}
export function matchUniqueTenancy(data, name, date) {
  const tenants=data.tenants.filter(t=>String(t.name).trim().toLowerCase()===name.toLowerCase());
  if(tenants.length!==1)return null;
  const active=data.tenancies.filter(t=>t.tenant_id===tenants[0].id&&t.starts_on<=date&&(!t.ends_on||t.ends_on>=date));
  if(active.length!==1)return null;
  const unit=data.units.find(u=>u.id===active[0].unit_id);
  const site=unit&&data.sites.find(s=>s.id===unit.site_id);
  if(!unit||!site||unit.archived_at||site.archived_at)return null;
  return {tenancy:active[0],tenant:tenants[0],unit,site};
}
