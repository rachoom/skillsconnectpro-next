// The dashboard and quick answers must use the same physical and tenancy rules.
/** @template {{id:string, [key:string]:any}} T
 * @param {{sites:T[],units:T[],tenancies:T[]}} data @param {string} date */
export function portfolioOccupancy(data,date) {
  const sites=data.sites.filter(s=>!s.archived_at);
  const ids=new Set(sites.map(s=>s.id));
  const units=data.units.filter(u=>!u.archived_at && ids.has(u.site_id));
  const active=data.tenancies.filter(t=>t.starts_on<=date&&(!t.ends_on||t.ends_on>=date));
  const leaseOccupied=new Set(active.map(t=>String(t.unit_id)));
  const occupied=new Set(units.filter(u=>u.occupancy_status==='occupied'||leaseOccupied.has(u.id)).map(u=>u.id));
  return {sites,units,active,leaseOccupied,occupied};
}

function after(date,days) {
  const day=new Date(date+'T00:00:00Z');
  day.setUTCDate(day.getUTCDate()+days);
  return day.toISOString().slice(0,10);
}
function lines(items,empty) {
  if(!items.length)return empty;
  return items.slice(0,40).join('\n')+(items.length>40 ? '\nShowing 40 of '+items.length+' matches. Open the relevant list for all records.' : '');
}

export function recordAnswer(q,{date,balances,vacant,requests,rent,cash,now}) {
  if(/\b(create|add|log|record|submit|send|assign|book|schedule|approve|cancel|change|update|close|pay|delete)\b/i.test(q)){
    return /maintenance|repair|job/i.test(q)
      ? 'No changes made. Open Maintenance and use the request form to review and confirm the work.'
      : 'No changes made. Open the relevant workspace form to review and confirm this action.';
  }
  if(/outstanding|not paid|unpaid|arrears|balance/i.test(q)){
    if(!rent)return 'Rent records are unavailable for this workspace.';
    return lines(balances.filter(x=>x.balance>0).map(x=>x.tenant+' · '+x.unit+' — '+cash(x.balance)+' outstanding, '+cash(x.arrears)+' overdue'),'No outstanding balances are recorded.');
  }
  if(/vacan|empty unit/i.test(q))return lines(vacant.map(x=>x.property+' · '+x.unit),'No vacant units are recorded.');
  if(/lease.*(expir|end)/i.test(q)){
    const match=q.match(/\b(\d{1,4})\s*days?\b/i);
    if(!match && /next|week|month|year|within|soon|today|tomorrow/i.test(q))
      return 'Please specify a number of days, for example leases expiring in the next 30 days.';
    const past=/expired|past|ago/i.test(q),days=match?Number(match[1]):null;
    const due=balances.filter(x=>x.lease_end && (!x.ended || past)).filter(x=>{
      if(past)return x.lease_end<date && (days===null||x.lease_end>=after(date,-days));
      return x.lease_end>=date && (days===null||x.lease_end<=after(date,days));
    }).sort((a,b)=>a.lease_end.localeCompare(b.lease_end));
    return lines(due.map(x=>x.tenant+' · '+x.unit+' — lease ends '+x.lease_end),'No matching lease expirations recorded.');
  }
  if(/maintenance|repair|overdue (?:jobs?|requests?)/i.test(q)){
    const open=requests.filter(x=>!['closed','cancelled','completed'].includes(x.status));
    const overdue=/overdue|past due/i.test(q);
    const missing=overdue?open.filter(x=>!Number.isFinite(Date.parse(x.due_at))).length:0;
    const matches=open.filter(x=>!overdue||Date.parse(x.due_at)<now);
    return lines(matches.map(x=>x.title+' · '+x.priority+' · '+x.status.replaceAll('_',' ')),overdue?'No overdue jobs with a recorded deadline.':'No open maintenance requests are recorded.')+
      (missing?'\nNo deadline recorded for '+missing+' open request(s). Check these separately.':'');
  }
  return '';
}

export function coverageWarning(categories) {
  const large=Object.entries(categories).filter(([,rows])=>rows.length>40);
  if(!large.length)return '';
  return 'I cannot give a reliable portfolio-wide answer from a limited sample. Open the relevant report or ask for vacant units, outstanding balances, lease dates or open maintenance. Record counts — '+
    large.map(([key,rows])=>key+' '+rows.length).join(', ')+'.';
}
