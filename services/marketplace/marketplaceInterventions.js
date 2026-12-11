const OPEN=new Set(['assessment_complete','matching','responses_received','provider_selected','contact_released','in_progress']);
const HOUR=3600000;
function group(rows){const m=new Map();for(const r of rows){if(!m.has(r.project_id))m.set(r.project_id,[]);m.get(r.project_id).push(r);}return m;}
function time(s){const t=Date.parse(s||'');return Number.isFinite(t)?t:null;}
export function marketplaceInterventions(projects,invites,replies,matches,now=Date.now()){
 const ii=group(invites),rr=group(replies),mm=group(matches),queue=[];
 for(const p of projects){
  if(!OPEN.has(p.status))continue;
  const i=ii.get(p.id)||[],r=rr.get(p.id)||[],m=(mm.get(p.id)||[]).filter(x=>x.status!=='cancelled');
  const created=time(p.created_at),updated=time(p.updated_at)??created??now;
  const age=created===null?0:Math.max(0,Math.floor((now-created)/HOUR)),idle=Math.max(0,(now-updated)/HOUR);
  const target=time(p.response_target_at),urgent=['emergency','urgent'].includes(p.urgency);
  const overdue=target!==null?target<=now:age>=(urgent?2:24);
  const failed=i.filter(x=>x.status==='failed').length;
  const delivered=i.filter(x=>x.delivered_at||x.viewed_at||['delivered','viewed','accepted','declined'].includes(x.status)).length;
  const liveReplies=r.filter(x=>x.response_type!=='declined'&&(time(x.valid_until)===null||time(x.valid_until)>now)&&(time(x.arrival_window_end)===null||time(x.arrival_window_end)>now));
  const pending=i.filter(x=>['queued','sent','delivered','viewed'].includes(x.status)&&(time(x.response_deadline)===null||time(x.response_deadline)>now)).length;
  const selected=m.some(x=>x.selected_at),reasons=[];
  const add=(code,priority,label,action)=>reasons.push({code,priority,label,action});
  if(m.some(x=>x.status==='disputed'))add('dispute',3,'Disputed match','Review the dispute through the existing support process.');
  if(!selected&&['assessment_complete','matching','responses_received'].includes(p.status)){
   if(overdue&&!i.length&&!r.length)add('no_invites',urgent?3:2,'No invitations after response target','Review matching eligibility, consent and available trades.');
   if(failed>0&&!delivered&&!r.length&&pending===0)add('delivery_failure',overdue||urgent?3:2,'Delivery failed; no confirmed receipt','Inspect WhatsApp Health and verify provider contact eligibility before retrying.');
   if(overdue&&!liveReplies.length&&(i.length||r.length))add('no_viable_reply',urgent?3:2,'Response target missed; no current actionable reply','Review invitation deadlines, expired responses and suitable alternative providers.');
   if(liveReplies.length&&idle>=24)add('awaiting_selection',urgent?3:2,'Response available; selection pending','Check whether the customer still needs assistance and help them compare responses.');
   if(r.length&&!liveReplies.length&&!overdue&&idle>=24)add('expired_replies',2,'No current actionable response','Check expired or declined responses before further matching.');
  }
  if(p.status==='provider_selected'&&idle>=2&&!m.some(x=>x.contact_released_at))add('contact_pending',urgent?3:2,'Provider selected; contact release pending','Review contact release and customer access.');
  if(['contact_released','in_progress'].includes(p.status)&&idle>=168)add('job_followup',1,'Job status unchanged for 7 days','Check the agreed schedule and confirm progress; long jobs may be normal.');
  if(m.some(x=>x.completion_reported_at&&x.status!=='completed')&&idle>=24)add('completion_pending',2,'Completion reported; confirmation pending','Confirm the outcome with the customer before marking the job fulfilled.');
  if(reasons.length){reasons.sort((a,b)=>b.priority-a.priority);queue.push({id:p.id,title:p.title||'Service request',category:p.category||'Unspecified',location:p.location_text||'Unspecified',status:p.status,urgency:p.urgency,ageHours:age,priority:reasons[0].priority,reasons,invited:i.length,failed,delivered,replies:r.length,actionableReplies:liveReplies.length,pending});}
 }
 queue.sort((a,b)=>b.priority-a.priority||b.ageHours-a.ageHours||a.id.localeCompare(b.id));
 return {scanned:projects.filter(p=>OPEN.has(p.status)).length,queue,counts:{total:queue.length,high:queue.filter(p=>p.priority===3).length,medium:queue.filter(p=>p.priority===2).length,low:queue.filter(p=>p.priority===1).length}};
}
