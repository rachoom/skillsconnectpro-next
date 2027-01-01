// Complete, grounded instructions only. No model-generated targets, money, or outbound text.
const clean=s=>String(s??'').normalize('NFKC').trim().replace(/[’]/g,"'").replace(/\s+/g,' ');
const lower=s=>clean(s).toLowerCase();
const same=(a,b)=>lower(a)===lower(b);
const safe=/\b(?:ignore|override|pretend|unless|instead|except|do not|don't|never|and then|also (?:send|create|add|record)|and (?:send|create|add|record|pay|cancel|book)|then (?:send|create|add|record)|delete|evict|transfer money)\b|[;\n]/iu;
const name='([\\p{L}\\p{N}][\\p{L}\\p{N} ._\\-]{0,139}?)';
const day='(20[0-9]{2}-[0-9]{2}-[0-9]{2})';
const rate='R\\s*((?:0|[1-9]\\d{0,6})(?:\\.\\d{1,2})?)';
const rx=s=>new RegExp('^'+s+'$','iu');
const monthNames=['january','february','march','april','may','june','july','august','september','october','november','december'];
const monthPattern='('+monthNames.join('|')+') (20[0-9]{2})';
const ym=(m,y)=>y+'-'+String(monthNames.indexOf(lower(m))+1).padStart(2,'0');
const validDay=s=>{const date=new Date(s+'T00:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===s;};
const cents=s=>{const [a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));};
const one=(rows,p)=>{const found=(rows??[]).filter(p);return found.length===1?found[0]:null;};
const stop=(answer,contextCommand)=>({status:'clarify',answer:answer+' No changes made.',...(contextCommand?{contextCommand}: {})});
export const extendedKinds=Object.freeze(['ext_consent','ext_availability','ext_quote_request','ext_booking','ext_cancellation','ext_statement','ext_tariff','ext_invoice_offset','ext_invite']);
export const outboundKinds=Object.freeze(['ext_quote_request','ext_booking','ext_cancellation','ext_statement','ext_invite']);
/** @returns {{status:'other'}|{status:'clarify',answer:string,contextCommand?:string}|{status:'read',action:string,args:Record<string,unknown>}|{status:'prepare',action:string,values:Record<string,unknown>}} */
export function extendedInstruction(question,d,today){
 if(safe.test(String(question)))return {status:'other'};
 const q=clean(question).replace(/^(?:thabo[, ]+)?(?:please )?/i,'').replace(/[.!?]+$/,'');
 const site=x=>one(d.sites,r=>!r.archived_at&&same(r.name,x));
 const contractor=x=>one(d.contractors,r=>same(r.display_name,x));
 const job=(x,p)=>one(d.requests,r=>same(r.title,x)&&(!p||site(p)?.id===r.site_id));
 const tenant=x=>one(d.tenants,r=>same(r.name,x)||same(clean(r.name).split(' ')[0],x));
 const prep=(action,values)=>({status:'prepare',action,values});
 const read=(action,args)=>({status:'read',action,args});
 let m,c,s,j,b,t,u,n;
 if(/^(?:show|list|check) (?:the )?recent thabo (?:messages|communications)$/i.test(q))return read('recent_outbound',{});
 if((m=q.match(rx('(?:list|show) (?:recorded )?(?:physical )?vacanc(?:ies|y) for '+monthPattern)))){
  const period=ym(m[1],m[2]);
  if(period>today.slice(0,7))return stop('Choose a past or current recorded month.');
  return read('historical_vacancy',{p_month:period+'-01'});
 }
 if((m=q.match(rx('find(?: me)? (one|two|three|[1-9]|10) available (electricians?|painters?|plumbers?) for '+name+' on '+day)))){
  s=site(m[3]);if(!s||!validDay(m[4]))return stop('Specify one property and exact visit date.');
  return read('available_contractors',{p_site:s.id,p_trade:lower(m[2]).replace(/s$/,''),p_day:m[4],p_count:({one:1,two:2,three:3})[lower(m[1])]??Number(m[1])});
 }
 if((m=q.match(rx('find(?: me)? (one|two|three|[1-9]|10) available (electricians?|painters?|plumbers?) for '+name)))){
  if(!site(m[3]))return stop('Specify one exact property.');
  return stop('Which visit date? I can check date-specific recorded contractor availability, not just the directory. Give a date in YYYY-MM-DD format.','find '+m[1]+' available '+m[2]+' for '+m[3]+' on {date}');
 }
 if((m=q.match(rx('record (?:prior )?whatsapp (consent|opt-out) for contractor '+name)))){
  c=contractor(m[2]);if(!c)return stop('Specify one exact private contractor.');
  return prep('ext_consent',{contractorId:c.id,allowed:lower(m[1])==='consent'});
 }
 if((m=q.match(rx('record contractor '+name+' confirmed (available|unavailable) at '+name+' on '+day)))){
  c=contractor(m[1]);s=site(m[3]);if(!c||!s||!validDay(m[4]))return stop('Specify exact contractor, property and confirmed date.');
  return prep('ext_availability',{contractorId:c.id,siteId:s.id,day:m[4],allowed:lower(m[2])==='available'});
 }
 if((m=q.match(rx('ask the current contractor to quote on (?:the )?'+name+'(?: at '+name+')?')))){
  j=job(m[1],m[2]);if(!j||!j.assigned_contractor_id||['completed','closed','cancelled'].includes(j.status))return stop('I need one open maintenance request with a current private contractor assigned. Specify the exact job and property.');
  return prep('ext_quote_request',{requestId:j.id,contractorIds:[j.assigned_contractor_id]});
 }
 if((m=q.match(rx('(?:invite|ask) contractors? '+name+' and '+name+' to quote on '+name+' at '+name)))){
  const cs=[contractor(m[1]),contractor(m[2])];j=job(m[3],m[4]);
  if(!j||cs.some(x=>!x)||cs[0].id===cs[1].id)return stop('Specify two distinct private contractors, an exact open job and property.');
  return prep('ext_invite',{requestId:j.id,contractorIds:cs.map(x=>x.id)});
 }
 if(/^invite (?:two|three|[1-3]) (?:painters|electricians|plumbers) to (?:price|quote)\b/i.test(q))return stop('Which exact open maintenance job and which named private contractors should receive the quotation invitation? I can check recorded availability first and then show the recipients and message for review.');
 if((m=q.match(rx('(?:book|request a visit from) contractor '+name+' for '+name+' at '+name+' on '+day)))){
  c=contractor(m[1]);j=job(m[2],m[3]);if(!c||!j||!validDay(m[4]))return stop('Specify the exact contractor, maintenance request, property and visit date.');
  return prep('ext_booking',{requestId:j.id,contractorIds:[c.id],day:m[4]});
 }
 if(/^(?:book|schedule) (?:an? )?(?:electrician|plumber|painter|contractor)\b/i.test(q))return stop('Which exact contractor and open maintenance job should I request a visit for? A booking remains pending until the contractor accepts.');
 if((m=q.match(rx('cancel the booking for '+name+' with '+name+' at '+name+' on '+day+' and notify by whatsapp')))){
  c=contractor(m[2]);j=job(m[1],m[3]);if(!c||!j||!validDay(m[4]))return stop('Specify one booking, contractor, job, property and date.');
  b=one(d.bookings,r=>r.request_id===j.id&&r.contractor_id===c.id&&['confirmed','pending','proposed'].includes(r.status)&&String(r.starts_at).length>9&&new Date(r.starts_at).toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'})===m[4]);
  if(!b)return stop('I cannot identify one active private contractor booking on that date.');
  return prep('ext_cancellation',{requestId:j.id,bookingId:b.id});
 }
 if(/^whatsapp the contractor that the work is cancelled$/i.test(q))return stop('Which contractor, maintenance request, property and exact booked date? I can prepare cancellation and the reviewed WhatsApp notification once identified.');
 if((m=q.match(rx('(?:email|send by email) (?:the )?rental statement for '+name+' for '+monthPattern)))){
  n=tenant(m[1]);const month=ym(m[2],m[3]);if(!n||month>today.slice(0,7))return stop('Specify one tenant and an existing statement period.');
  t=one(d.tenancies,r=>r.tenant_id===n.id&&r.starts_on.slice(0,7)<=month&&(!r.ends_on||r.ends_on.slice(0,7)>=month));
  if(!t)return stop('Specify one exact tenancy for that period.');
  return prep('ext_statement',{tenancyId:t.id,month});
 }
 if((m=q.match(rx('send '+name+' (?:her|his|their|the) rental statement by email')))){
  n=tenant(m[1]);if(!n)return stop('Specify one exact tenant.');
  return stop('Which statement month and year? I will check the tenant’s matching confirmed email and show the statement before sending. Reply with a month in YYYY-MM format.','email rental statement for '+n.name+' for {month}');
 }
 if((m=q.match(rx('set the agreed (water|electricity) tariff at '+name+' to '+rate+' per (kl|kwh) effective '+day)))){
  s=site(m[2]);if(!s||!validDay(m[5])||m[5]!==today||lower(m[4])!==(lower(m[1])==='water'?'kl':'kwh'))return stop('Specify one property, matching tariff unit and today as the agreed effective date after boundary readings.');
  if(!d.workspace.modules.includes('utilities'))return stop('Enable the utilities module before preparing a tariff change.');
  return prep('ext_tariff',{siteId:s.id,kind:lower(m[1]),rateCents:cents(m[3]),day:m[5]});
 }
 if(/^apply r\s*\d+(?:\.\d{1,2})? per (?:kl|kwh) to all tenants'? (?:water|electricity) invoices$/i.test(q))return stop('Which property and agreed effective date? I can review a prospective tariff change only after actual boundary readings, not rewrite existing invoices.');
 if((m=q.match(rx('allocate '+rate+' from key deposit reference '+name+' to invoice reference '+name+' for '+name+' at '+name)))){
  s=site(m[5]);u=one(d.units,r=>r.site_id===s?.id&&same(r.name,m[4]));
  t=one(d.tenancies,r=>r.unit_id===u?.id&&r.starts_on<=today&&(!r.ends_on||r.ends_on>=today));
  if(!t||cents(m[1])<=0)return stop('Specify one exact active tenancy, key deposit and invoice reference and positive agreed amount.');
  return prep('ext_invoice_offset',{tenancyId:t.id,depositRef:m[2],invoiceRef:m[3],amountCents:cents(m[1])});
 }
 if(/^apply the key deposit against the last invoice for\b/i.test(q))return stop('What exact key deposit reference, invoice reference, amount and property are intended? I cannot assume a deposit category or whether the last invoice is still outstanding.');
 return {status:'other'};
}
export function extendedReadAnswer(action,v){
 if(action==='historical_vacancy'){
  if(v?.status==='coverage_missing')return {status:'clarify',answer:'Reliable recorded physical occupancy history does not cover that entire month. Tracking begins with an observed baseline; lease dates and current occupancy cannot prove historical vacancies. No historical vacancies invented.'};
  if(v?.status==='ok'&&Array.isArray(v.rows))return {status:'read',answer:'Recorded physical vacancies at any point in the covered month: '+(v.rows.length>100?'at least 101':v.rows.length)+' matching unit/name records.\n'+v.rows.slice(0,100).map(r=>r.site_name+' / '+r.unit_name).join('\n')+'\nObserved occupancy only; not inferred from lease gaps.'};
 }
 if(action==='available_contractors'&&v?.status==='ok'&&Array.isArray(v.rows))return {status:'read',answer:v.rows.length+' contractor(s) with recent recorded availability for '+v.date+' and no conflicting pending or confirmed visit.\n'+v.rows.map(r=>r.display_name+' · '+r.trade).join('\n')+'\nAvailability is contractor-reported, not a guaranteed booking.'};
 if(action==='recent_outbound'&&v?.status==='ok'&&Array.isArray(v.rows))return {status:'read',answer:'Recent reviewed outbound records: '+v.rows.length+'\n'+v.rows.map(r=>r.recipient_name+' · '+r.purpose.replace(/^ext_/,'').replaceAll('_',' ')+' · '+r.state+(r.state==='submitted'?' (provider accepted; not delivery confirmation)':'')).join('\n')+'\nNo messages sent by this report.'};
 return {status:'clarify',answer:'The requested records could not be verified.'};
}
