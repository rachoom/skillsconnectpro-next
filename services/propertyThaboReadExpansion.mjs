// Additional read-only tools. The provider supplies typed arguments; the
// application independently matches the whole request, resolves records and
// does all arithmetic. Never execute or infer a mutation.
const clean=s=>String(s??'').normalize('NFKC').trim().replace(/[’]/g,"'").replace(/\s+/g,' ').toLowerCase();
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const caption=s=>typeof s==='string'&&s.trim()===s&&s.length>=1&&s.length<=160&&!/[\x00-\x1F\x7F]/.test(s);
const amountPattern='(?:0|[1-9]\\d{0,10})(?:\\.\\d{1,3}|,\\d{1,2})?';
const milli=s=>{
 if(typeof s!=='number'&&typeof s!=='string')throw Error('Invalid quantity');
 const source=String(s);
 if(!new RegExp('^'+amountPattern+'$').test(source))throw Error('Invalid quantity');
 const v=source.replace(',','.');
 const [whole,fraction='']=v.split('.');
 const n=Number(whole)*1000+Number(fraction.padEnd(3,'0'));
 if(!Number.isSafeInteger(n))throw Error('Invalid quantity');
 return n;
};
const quantity=n=>String(n/1000);
const qMoney=n=>{
 if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid quote');
 return new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(n/100);
};
const quoteCents=v=>{
 if(typeof v!=='string'&&typeof v!=='number')throw Error('Missing quote amount');
 const s=String(v);
 if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(s))throw Error('Invalid quote amount');
 const [a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));
};
const same=(a,b)=>clean(a)===clean(b);
const roles=c=>['owner','manager','finance'].includes(c.data.role)&&c.data.workspace.modules.includes('property');
const available=c=>roles(c)&&c.data.workspace.modules.includes('utilities');
const fields=(a,required,optional=[])=>{
 if(!a||Object.keys(a).some(k=>!required.includes(k)&&!optional.includes(k))||
   required.some(k=>!Object.hasOwn(a,k)))throw Error('Invalid arguments');
 return a;
};
const requireName=v=>{if(!caption(v))throw Error('Missing exact name');return v;};
const kind=v=>{if(!['water','electricity'].includes(v))throw Error('Invalid utility');return v;};
const date=v=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw Error('Invalid date');
 return v;
};
const stop=text=>({status:'clarify',text});
const ok=text=>({status:'ok',text});
const limited=(rows)=>rows.slice(0,25).concat(rows.length>25?['Showing 25 of '+rows.length+' matching records. Open the full workspace for the remainder.']:[]).join('\n');
function namedLease(data,target,today){
 // Exact full name or unique first name; never guess at a duplicate name.
 const people=data.tenants.filter(n=>same(n.name,target)||clean(n.name).split(' ')[0]===clean(target));
 if(people.length!==1)return null;
 const active=data.tenancies.filter(t=>t.tenant_id===people[0].id&&date(t.starts_on)<=today&&(!t.ends_on||date(t.ends_on)>=today));
 if(active.length!==1)return null;
 const lease=active[0],unit=data.units.find(u=>u.id===lease.unit_id&&!u.archived_at);
 const site=data.sites.find(s=>s.id===unit?.site_id&&!s.archived_at);
 return site?{lease,unit,site,tenant:people[0]}:null;
}
// Strict whole-question matching is deliberate for these initial live read
// schemas. Unknown time windows, qualifiers, extra actions and mismatched
// literals fail closed. Extend language coverage with reviewed examples.
export function expansionMatches(tool,a,question){
 const q=clean(question).replace(/^(?:thabo[, ]+)?(?:please )?/,'').replace(/[.!?]+$/,'').replace(/,? please$/,'');
 const match=pattern=>new RegExp('^(?:'+pattern+')$','iu').test(q);
 const literal=v=>escape(clean(v));
 if(tool==='deposit_balance'){
  const t=literal(a.target);
  return match('what deposit is '+t+' holding with us|(?:show|check|view|tell me) (?:the )?(?:recorded )?deposit balance for '+t+'|what is '+t+"(?:'s)? (?:recorded )?deposit balance|how much deposit (?:is held|do we hold) for "+t+
   '|(?:could you )?check how much of '+t+"(?:'s)? deposit we (?:still )?hold"+
   '|hoeveel van '+t+' se deposito hou ons (?:nog)?'+
   '|singakanani isibambiso sika'+t+' esisasiphethe'+
   '|re sa tshwere bokae ba dipositi ya '+t);
 }
 if(tool==='quote_comparison'){
  const t=literal(a.request),p=a.property?' at '+literal(a.property):'';
  return match('(?:compare|show|list|view) (?:the )?(?:recorded )?(?:contractor )?(?:quotes|quotations) for (?:the )?'+t+p);
 }
 if(tool==='meter_history'){
  const p=literal(a.property),k=literal(a.kind);
  return match('(?:show|list|view|check) (?:the )?(?:recorded )?'+k+' (?:meter )?(?:readings|reading history|meter history) (?:for|at) '+p);
 }
 if(tool==='utility_usage'){
  // Match the numeric literals from the request exactly, including decimals.
  const m=q.match(new RegExp('^calculate (water|electricity) (?:usage|consumption) for (.+?) from ('+amountPattern+') to ('+amountPattern+') (kl|kwh)$','iu'));
  return !!m&&same(m[1],a.kind)&&same(m[2],a.target)&&milli(m[3])===milli(a.from)&&milli(m[4])===milli(a.to)&&m[5]===(a.kind==='water'?'kl':'kwh');
 }
 return false;
}
export const expansionCatalogue=Object.freeze([
 'deposit_balance {target: exact tenant name or unique supplied first name} — current recorded deposit on one active tenancy only; no changes',
 'quote_comparison {request: exact maintenance title, property?: exact property name} — recorded contractor quotations including statuses and amounts, no approvals',
 'meter_history {property: exact property name, kind: water|electricity} — recorded meter readings at one property, no billing or period filters',
 'utility_usage {target: exact tenant name or unique supplied first name, kind: water|electricity, from: decimal string, to: decimal string} — calculate a difference from two user-supplied readings in kL or kWh; no tariff or record change'
]);
export function expansionTools({links,ledgerSummary,money}){
 const verified=(tool,run)=>(c,a)=>expansionMatches(tool,a,c.question)?run(c,a):stop('I could not verify the complete request for that report. Please specify the exact target and details.');
 return {
  deposit_balance:{
   mode:'read',allowed:c=>roles(c)&&c.data.workspace.modules.includes('rent'),
   validate:a=>{fields(a,['target']);return {target:requireName(a.target)};},
   run:verified('deposit_balance',({data,today},a)=>{
    const row=namedLease(data,a.target,today);
    if(!row)return stop('Select one active tenancy using the exact tenant name. A duplicate or former tenancy needs separate review.');
    const map=links(data),entries=map.rowsByLease.get(row.lease.id)??[];
    if(new Set(entries.map(e=>e.id)).size!==entries.length||entries.some(e=>!e.id||!date(e.effective_on)||!/^[-]?[1-9]\d*$/.test(String(e.amount_cents))||!Number.isSafeInteger(Number(e.amount_cents))))throw Error('Invalid ledger entries');
    const deposit=ledgerSummary(entries,today).deposit;
    if(!Number.isSafeInteger(deposit)||deposit<0)throw Error('Invalid deposit balance');
    return ok(row.tenant.name+' · '+row.site.name+' / '+row.unit.name+'\nRecorded deposit held on this active tenancy as of '+today+': '+money(deposit)+'\nExcludes rent and other charges. This is the ledger balance, not a bank reconciliation.');
   })
  },
  quote_comparison:{
   mode:'read',allowed:roles,
   validate:a=>{fields(a,['request'],['property']);return {request:requireName(a.request),...(a.property===undefined?{}:{property:requireName(a.property)})};},
   run:verified('quote_comparison',({data},a)=>{
    if(!Array.isArray(data.quotes)||!Array.isArray(data.requests))throw Error('Quote records unavailable');
    const sites=data.sites.filter(s=>!s.archived_at&&(!a.property||same(s.name,a.property)));
    if(a.property&&sites.length!==1)return stop('Specify one exact property.');
    const selected=data.requests.filter(r=>same(r.title,a.request)&&sites.some(s=>s.id===r.site_id));
    if(selected.length!==1)return stop('Specify one exact maintenance request and its property to compare quotations.');
    const r=selected[0],site=sites.find(s=>s.id===r.site_id);
    const rows=data.quotes.filter(q=>q.request_id===r.id).map(q=>{
     if(!q.id||!caption(q.contractor_name)||q.currency!=='ZAR'||!['submitted','revision_requested','approved','rejected'].includes(q.status))throw Error('Invalid quotation');
     return {...q,cents:quoteCents(q.amount)};
    }).sort((a,b)=>a.cents-b.cents||String(a.id).localeCompare(String(b.id)));
    if(new Set(rows.map(q=>q.id)).size!==rows.length)throw Error('Duplicate quote');
    return ok(r.title+' · '+site.name+'\n'+rows.length+' recorded quotation(s)'+(rows.length?' (ordered by amount):\n'+limited(rows.map(q=>q.contractor_name+' — '+qMoney(q.cents)+' · '+q.status.replaceAll('_',' '))):'. No matching quotations are recorded.')+'\nPrices alone do not establish scope, availability or suitability. Nothing has been approved.');
   })
  },
  meter_history:{
   mode:'read',allowed:available,
   validate:a=>{fields(a,['kind','property']);return {kind:kind(a.kind),property:requireName(a.property)};},
   run:verified('meter_history',({data,today},a)=>{
    if(!Array.isArray(data.meters)||!Array.isArray(data.readings))throw Error('Meter records unavailable');
    const sites=data.sites.filter(s=>same(s.name,a.property));
    if(sites.length!==1)return stop('Select one exact property.');
    const units=data.units.filter(u=>u.site_id===sites[0].id);
    const meters=data.meters.filter(m=>m.kind===a.kind&&units.some(u=>u.id===m.unit_id));
    const selected=data.readings.filter(r=>meters.some(m=>m.id===r.meter_id));
    if(new Set(selected.map(r=>r.id)).size!==selected.length)throw Error('Duplicate reading');
    const rows=selected.map(r=>{
     const m=meters.find(m=>m.id===r.meter_id),u=units.find(u=>u.id===m.unit_id);
     if(!r.id||!caption(m.name)||!caption(u.name)||date(r.reading_on)>today)throw Error('Invalid reading');
     const start=milli(r.previous),end=milli(r.current_value);
     // Stored consumption is authoritative, including supported opening/reset rules.
     const usage=milli(r.consumption);
     return {date:r.reading_on,text:u.name+' / '+m.name+' · '+r.reading_on+' — '+quantity(start)+' → '+quantity(end)+' · recorded usage '+quantity(usage)+' '+(a.kind==='water'?'kL':'kWh')+' · '+(r.ledger_id?'posted':'not posted')};
    }).sort((a,b)=>b.date.localeCompare(a.date)||a.text.localeCompare(b.text));
    return ok(sites[0].name+' · '+a.kind+' meter history\n'+meters.length+' registered meter(s); '+rows.length+' recorded reading(s).\n'+(rows.length?limited(rows.map(r=>r.text)):'No readings recorded for these meters.')+'\nRecorded data only. No billing or meter changes made.');
   })
  },
  utility_usage:{
   mode:'read',allowed:available,
   validate:a=>{
    fields(a,['target','kind','from','to']);
    if(typeof a.from!=='string'||typeof a.to!=='string')throw Error('Use exact decimal strings');
    milli(a.from);milli(a.to);return {target:requireName(a.target),kind:kind(a.kind),from:a.from,to:a.to};
   },
   run:verified('utility_usage',({data,today},a)=>{
    const row=namedLease(data,a.target,today);
    if(!row)return stop('Specify one active tenancy using the exact tenant name.');
    const from=milli(a.from),to=milli(a.to);
    if(to<from)return stop('The closing reading is lower than the opening reading. Review the meter reset or replacement before calculating usage.');
    const unit=a.kind==='water'?'kL':'kWh';
    return ok(row.tenant.name+' · '+row.site.name+' / '+row.unit.name+'\n'+a.kind+' usage calculated from your supplied readings: '+quantity(to)+' − '+quantity(from)+' = '+quantity(to-from)+' '+unit+'\nThis is a calculation only. No meter reading, tariff or bill was recorded.');
   })
  }
 };
}
