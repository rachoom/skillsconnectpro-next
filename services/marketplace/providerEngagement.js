import { providerPerformance } from './providerPerformance.js';
import { effectiveAvailability } from './providerAvailabilityPolicy.js';
function group(rows,key) {
  const map=new Map();
  for(const row of rows){const id=String(row[key]);if(!map.has(id))map.set(id,[]);map.get(id).push(row);}
  return map;
}
// Private operational signals, never public reputation ratings or automatic penalties.
export function providerEngagement(profiles,invites,replies,availability,{since,now=Date.now()}) {
  const byInvite=group(invites,'provider_id'),byReply=group(replies,'provider_id'),byAvailability=group(availability,'provider_id');
  const lower=Date.parse(since);
  const rows=profiles.map(p=>{
    const id=String(p.id);
    const history=(byInvite.get(id)||[]).filter(i=>Date.parse(i.created_at)>=lower&&Date.parse(i.created_at)<=now);
    const metrics=providerPerformance(history,byReply.get(id)||[],[],{since,now});
    const avail=byAvailability.get(id)?.[0];
    const state=effectiveAvailability(avail,now);
    const failed=history.filter(i=>i.status==='failed').length;
    const unconfirmed=history.filter(i=>!i.delivered_at&&!i.viewed_at&&['sent','queued','pending'].includes(i.status)).length;
    const lastReply=(byReply.get(id)||[]).map(r=>r.created_at).filter(t=>Date.parse(t)>=lower&&Date.parse(t)<=now).sort().at(-1)||null;
    const flags=[];
    if(metrics.answered>0)flags.push('responsive');
    if(metrics.received===0)flags.push('not_reached');
    if(failed>0)flags.push('delivery_issue');
    if(metrics.overdue>0)flags.push('follow_up');
    if(metrics.pending>0)flags.push('awaiting_reply');
    if(['available_now','available_today','available_later'].includes(state))flags.push('available');
    if(state==='unavailable')flags.push('paused');
    if(state==='unknown')flags.push('unconfirmed');
    return {id:p.id,name:p.name?.trim()||[p.first_name,p.last_name].filter(Boolean).join(' ')||'Provider #'+id,category:p.category||'Not specified',location:p.location||'Not specified',claimed:Boolean(p.is_claimed),availability:state,availableUntil:state==='unknown'?null:avail?.available_until||null,lastReply,invited:history.length,failed,unconfirmed,...metrics,flags};
  });
  const counts={total:rows.length,reached:rows.filter(r=>r.received>0).length,claimed:rows.filter(r=>r.claimed).length};
  for(const key of ['responsive','not_reached','delivery_issue','follow_up','awaiting_reply','available','paused','unconfirmed'])counts[key]=rows.filter(r=>r.flags.includes(key)).length;
  return {counts,rows};
}
