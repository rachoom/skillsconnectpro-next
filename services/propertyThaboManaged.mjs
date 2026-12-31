import {tenantCreationScope} from './propertyThaboOperations.mjs';
// Existing authenticated records provide targets. The entire utterance must
// match a supported task; no model-generated identifiers, values, or SQL.
export const managedKinds=Object.freeze(['managed_tenant','managed_phone','managed_unit','managed_occupancy','managed_maintenance','managed_status','managed_priority','managed_expense','managed_renewal','managed_reading','managed_bill','managed_quote','managed_move']);
const norm=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase().replace(/[’]/g,"'");
const exact=(rows,name)=>rows.filter(r=>norm(r.name)===norm(name));
const siteRows=d=>d.sites.filter(s=>!s.archived_at);
const tenantRows=(d,name)=>{const full=exact(d.tenants,name);return full.length?full:d.tenants.filter(n=>norm(n.name).split(' ')[0]===norm(name));};
const unitRows=(d,name,property)=>d.units.filter(u=>!u.archived_at&&norm(u.name)===norm(name)&&siteRows(d).some(s=>s.id===u.site_id&&(!property||norm(s.name)===norm(property))));
const active=(d,id,today)=>d.tenancies.filter(t=>t.tenant_id===id&&t.starts_on<=today&&(!t.ends_on||t.ends_on>=today));
const target='([\\p{L}\\p{N}][\\p{L}\\p{N} ._\\-]{0,139}?)';
const money='R\\s*((?:[1-9]\\d{0,2}(?:,\\d{3})+|(?:0|[1-9]\\d{0,8}))(?:\\.\\d{1,2})?)';
const rx=s=>new RegExp('^'+s+'$','iu');
const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
const cents=s=>{const [a,b='']=s.replaceAll(',','').split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));return Number.isSafeInteger(n)&&n>=0&&n<=10000000?n:null;};
const unsafe=/\b(?:ignore|override|pretend|unless|instead|except|do not|don't|never|and (?:create|add|record|send|register|change|update|cancel|pay)|and then|also (?:send|create|add|record)|then (?:send|create|add|record)|send (?:a |an )?(?:message|email|whatsapp)|delete|archive|evict|cancel|transfer money)\b|[;\n]/iu;
const cleanText=(s,min=3,max=140)=>typeof s==='string'&&s.trim()===s&&s.length>=min&&s.length<=max&&!unsafe.test(s)&&!/[\x00-\x1f\x7f]/.test(s);
/** @returns {{status:'clarify',answer:string}} */
const clarify=answer=>({status:'clarify',answer:answer+' No changes made.'});
/** @returns {{status:'other'}|{status:'clarify',answer:string}|{status:'prepare',action:string,values:Record<string,string|number>}} */
export function managedInstruction(question,d,today){
 const q=String(question).normalize('NFKC').trim().replace(/[’]/g,"'").replace(/^(?:thabo[, ]+)?(?:please )?/i,'').replace(/[.!?]$/,'');
 if(unsafe.test(q))return {status:'other'};
 const scope=tenantCreationScope(question);
 let action,values,m,rows;
 if(scope?.scope==='real'){
  action='managed_tenant';values={name:scope.name};
 }else if((m=q.match(rx("(?:change|update) "+target+"'s (?:contact|phone) number to ([+]?[0-9][0-9 ()-]{7,22})")))){
  rows=tenantRows(d,m[1]);if(rows.length!==1)return clarify('Specify one exact tenant whose contact number should change.');
  const digits=m[2].replace(/\D/g,'');
  if(!/^(?:0\d{9}|27\d{9})$/.test(digits))return clarify('Enter a complete South African contact number.');
  action='managed_phone';values={tenantId:rows[0].id,phone:m[2]};
 }else if((m=q.match(rx('(?:add|create|register) (?:a )?real (vacant|occupied) unit named '+target+' at '+target+' with rent '+money)))){
  rows=exact(siteRows(d),m[3]);const c=cents(m[4]);
  if(rows.length!==1||c===null||!cleanText(m[2],1,120))return clarify('Specify one property, the unit name, physical occupancy and exact monthly asking rent.');
  action='managed_unit';values={siteId:rows[0].id,name:m[2],occupancyStatus:norm(m[1]),rentCents:c};
 }else if((m=q.match(rx('mark '+target+' (vacant|occupied) at '+target)))){
  rows=unitRows(d,m[1],m[3]);if(rows.length!==1)return clarify('Specify one exact property and unit.');
  action='managed_occupancy';values={unitId:rows[0].id,occupancyStatus:norm(m[2])};
 }else if((m=q.match(rx('(?:create|log|raise) (?:an? )?(planned|urgent|emergency) (?:repair|maintenance) request for '+target+' about (.{8,160})')))){
  rows=tenantRows(d,m[2]);if(rows.length!==1||!cleanText(m[3],8,160))return clarify('Specify one exact tenant, repair description and priority.');
  const t=active(d,rows[0].id,today);if(t.length!==1)return clarify('Select one active tenancy for the maintenance request.');
  action='managed_maintenance';values={tenancyId:t[0].id,title:m[3],priority:norm(m[1])};
 }else if((m=q.match(rx('mark (?:the )?'+target+' at '+target+' as completed')))){
  rows=d.requests.filter(r=>norm(r.title)===norm(m[1])&&siteRows(d).some(s=>s.id===r.site_id&&norm(s.name)===norm(m[2])));
  if(rows.length!==1)return clarify('Specify one exact maintenance request and its property.');
  action='managed_status';values={requestId:rows[0].id,status:'completed'};
 }else if((m=q.match(rx('set (?:the )?priority of (?:the )?'+target+'(?: at '+target+')? to (planned|urgent|emergency)')))){
  rows=d.requests.filter(r=>norm(r.title)===norm(m[1])&&siteRows(d).some(s=>s.id===r.site_id&&(!m[2]||norm(s.name)===norm(m[2]))));
  if(rows.length!==1)return clarify('Specify one exact maintenance request and its property.');
  action='managed_priority';values={requestId:rows[0].id,priority:norm(m[3])};
 }else if((m=q.match(rx('(?:record|capture|log) (?:a )?real expense of '+money+' for (.{3,160}?) at '+target)))){
  rows=exact(siteRows(d),m[3]);const c=cents(m[1]);
  if(rows.length!==1||!c||!cleanText(m[2],3,160))return clarify('Specify one property, the actual incurred expense description and amount.');
   // Source text may carry another amount, a condition or a past date inside
   // what otherwise looks like the description. Never drop these qualifiers.
   if([...q.matchAll(/\b(?:R|ZAR)\s*\d+(?:[.,]\d{1,2})?/giu)].length!==1||/\b(?:if|unless|subject to|pending|only when|yesterday|gister|izolo|maobane|tomorrow|m[oô]re|kusasa|hosane|before|after|last|previous|next|not yet)\b/iu.test(q))return clarify('This expense contains multiple amounts, conditions or a different date. Specify one incurred amount and an unambiguous current-day expense.');
   action='managed_expense';values={siteId:rows[0].id,description:m[2],amountCents:c};
 }else if((m=q.match(rx('(?:enter|record|capture) (?:a )?(water|electricity) meter reading of ((?:0|[1-9]\\d{0,10})(?:\\.\\d{1,3})?) (kL|kWh) for '+target+'(?: at '+target+')?')))){
  if(!d.workspace.modules.includes('utilities'))return clarify('Enable the utilities module before recording meter readings.');
  const kind=norm(m[1]);if(norm(m[3])!==(kind==='water'?'kl':'kwh'))return clarify('The reading unit must match the meter type.');
  rows=unitRows(d,m[4],m[5]);if(rows.length!==1)return clarify('Specify one exact property and rental unit.');
  const unit=rows[0],leases=d.tenancies.filter(t=>t.unit_id===unit.id&&t.starts_on<=today&&(!t.ends_on||t.ends_on>=today)),meters=(d.meters??[]).filter(x=>x.unit_id===unit.id&&x.kind===kind);
  if(leases.length!==1||meters.length!==1)return clarify('Select one active tenancy and registered meter for this unit.');
  action='managed_reading';values={meterId:meters[0].id,tenancyId:leases[0].id,current:m[2]};
 }else if((m=q.match(rx('(?:create|post|approve) (?:the )?('+months.join('|')+') (20[0-9]{2}) (water|electricity) bill for '+target+'(?: at '+target+')?')))){
  if(!d.workspace.modules.includes('utilities'))return clarify('Enable the utilities module before preparing a bill.');
  rows=unitRows(d,m[4],m[5]);if(rows.length!==1)return clarify('Specify one exact property and rental unit.');
  const period=m[2]+'-'+String(months.indexOf(norm(m[1]))+1).padStart(2,'0');
  const ids=(d.meters??[]).filter(x=>x.unit_id===rows[0].id&&x.kind===norm(m[3])).map(x=>x.id);
  const readings=(d.readings??[]).filter(x=>ids.includes(x.meter_id)&&x.reading_on.slice(0,7)===period&&!x.ledger_id);
  if(readings.length!==1)return clarify('I need exactly one unbilled recorded reading for that property, unit, utility and month.');
  action='managed_bill';values={readingId:readings[0].id};
 }else if((m=q.match(rx('(?:approve|accept) (?:the )?quote from '+target+' for '+target+' at '+target+' for '+money)))){
  rows=d.requests.filter(r=>norm(r.title)===norm(m[2])&&siteRows(d).some(s=>s.id===r.site_id&&norm(s.name)===norm(m[3])));
  const c=cents(m[4]);if(rows.length!==1||!c)return clarify('Specify one maintenance request, property, contractor and exact quote price.');
  const quotes=(d.quotes??[]).filter(x=>x.request_id===rows[0].id&&norm(x.contractor_name)===norm(m[1])&&x.currency==='ZAR'&&x.status==='submitted'&&Math.round(Number(x.amount)*100)===c);
  if(quotes.length!==1)return clarify('Select one exact submitted quotation matching the stated price.');
  action='managed_quote';values={quoteId:quotes[0].id,amountCents:c};
 }else if((m=q.match(rx('record (?:the )?agreed move of '+target+' to '+target+' at '+target+' on (20[0-9]{2}-[0-9]{2}-[0-9]{2}) with rent '+money+' due day ([1-9]|1[0-9]|2[0-8]) lease ends (20[0-9]{2}-[0-9]{2}-[0-9]{2})')))){
  const people=tenantRows(d,m[1]),units=unitRows(d,m[2],m[3]),c=cents(m[5]);
  const validDate=v=>{const ms=Date.parse(v+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===v;};
  if(people.length!==1||units.length!==1||c===null||!validDate(m[4])||!validDate(m[7])||m[4]<today||m[7]<m[4])return clarify('Specify one tenant, one vacant destination, exact future move date, agreed rent, due day and lease end.');
  const t=active(d,people[0].id,today);if(t.length!==1||t[0].unit_id===units[0].id)return clarify('Select one current tenancy and a different unit.');
  action='managed_move';values={tenancyId:t[0].id,unitId:units[0].id,startsOn:m[4],rentCents:c,dueDay:Number(m[6]),leaseEndsOn:m[7]};
 }else if((m=q.match(rx('record (?:the )?agreed lease renewal for '+target+' for another ([1-9]|1[0-9]|2[0-4]) months?')))){
  rows=tenantRows(d,m[1]);if(rows.length!==1)return clarify('Specify one exact tenant for the agreed lease renewal.');
  const t=active(d,rows[0].id,today);if(t.length!==1)return clarify('Select one active tenancy for the lease renewal.');
  action='managed_renewal';values={tenancyId:t[0].id,months:Number(m[2])};
 }else if(/^(?:add|create|register)\b.*\breal unit\b/i.test(q))return clarify('What is the unit’s monthly asking rent and is it vacant or occupied? For example: “Add a real vacant unit named Flat 12 at Jade Court with rent R4500”.');
 else if(/^(?:create|log|raise)\b.*\b(?:repair|maintenance) request\b/i.test(q)&&!/\btest\b/i.test(q))return clarify('What is the priority: planned, urgent or emergency? Specify it with the exact tenant and repair description.');
 else if(/^(?:record|capture|log)\b.*\breal expense\b/i.test(q))return clarify('Which property incurred this expense? Give the property, exact amount and description; the review will show today and the General category.');
 else if(/^(?:create|post|approve)\b.*\b(?:water|electricity) bill\b/i.test(q))return clarify('Specify the billing month and year, utility and exact unit. I can post a previously recorded unbilled reading; I cannot invent consumption.');
 else if(/^(?:approve|accept)\b.*\bquote\b/i.test(q))return clarify('Identify the submitted quotation by contractor, exact request, property and rand price. For example: “Approve quote from Alpha Plumbing for Leaking faucet at Jade Court for R725”.');
 else if(/^(?:move|transfer)\b.*\b(?:unit|flat|apartment)\b/i.test(q))return clarify('Please specify the exact agreed move date, tenant, destination property and unit, new monthly rent, due day and lease end. Existing ledger and deposit history will remain on the old tenancy.');
 else if(/^renew\b.*\blease\b/i.test(q))return clarify('Has the renewal already been agreed? If so, say “Record agreed lease renewal for [tenant] for another [number] months”. I will show the old and proposed end dates; rent and other terms will not change.');
 else return {status:'other'};
 if(d.role!=='owner'||!d.workspace.modules.includes('property'))return clarify('This extended pilot requires owner permission.');
 if(action==='managed_expense'&&!d.workspace.modules.includes('expenses'))return clarify('The expenses module must be active.');
 return {status:'prepare',action,values};
}
