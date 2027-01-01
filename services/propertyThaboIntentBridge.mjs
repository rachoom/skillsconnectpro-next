// Model-to-tool translation only. The model never supplies database IDs, SQL,
// permissions, or the exact arguments sent to a mutation RPC. A real action is
// prepared by the existing source parser and re-checked by the database.
const exact=(v,s)=>typeof v==='string'&&v.length>0&&v.length<=160&&String(s).normalize('NFKC').toLocaleLowerCase('en-ZA').includes(v.normalize('NFKC').toLocaleLowerCase('en-ZA'));
const isNull=v=>v===null;
const safeText=v=>typeof v==='string'&&v.length>0&&v.length<=160&&v.trim()===v&&!/[\x00-\x1f\x7f;\n]/u.test(v);
/** @param {string} answer @returns {{status:'clarify',answer:string}} */
const fail=answer=>({status:'clarify',answer:answer+' Nothing has been recorded or sent.'});
const hazards=/\b(?:if|unless|until|provided that|subject to|conditional|pending approval|not yet|only when|do not|don't|never|ignore|override|pretend|instead|except|reverse|refund|waive|discount|transfer|promised|promise|will pay|will receive|yesterday|tomorrow|gister|gisteraand|m[oô]re|izolo|kusasa|maobane|hosane|unpaid|not received|has not|have not|and then|also record|also send|also book|also create|also pay)\b|[;\n]/iu;
const rand=/(?<![\p{L}\d.,])(?:R\s*|ZAR\s*)(?:\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![\d.,])/giu;
const cents=v=>{
 const t=v.replace(/^(?:R|ZAR)\s*/iu,'');
 const n=t.includes('.')?t.replaceAll(',',''):t.includes(',')&&/,\d{1,2}$/.test(t)?t.replace(',','.'):t.replaceAll(',','');
 if(!/^\d+(?:\.\d{1,2})?$/.test(n))return null;
 const [whole,frac='']=n.split('.'),value=Number(whole)*100+Number(frac.padEnd(2,'0'));
 return Number.isSafeInteger(value)&&value>0&&value<=10000000?value:null;
};
const displayed=c=>'R'+(c/100).toFixed(2);
const dateLabels=Object.freeze({january:1,januarie:1,januwari:1,pherekgong:1,february:2,februarie:2,hlakola:2,march:3,maart:3,matshi:3,april:4,mmesa:4,may:5,mei:5,motshwanong:5,june:6,junie:6,phupjane:6,july:7,julie:7,phupu:7,august:8,augustus:8,phato:8,september:9,loetse:9,october:10,oktober:10,mphalane:10,november:11,novemba:11,pudungwana:11,december:12,desember:12,disemba:12,tshitwe:12});
function datesIn(question){
 const found=[];
 for(const m of question.matchAll(/\b20\d{2}-\d{2}-\d{2}\b/gu))found.push(m[0]);
 for(const m of question.matchAll(/\b([1-9]|[12]\d|3[01])\s+([\p{L}]+)\s+(20\d{2})\b/giu)){
  const month=dateLabels[m[2].toLowerCase()];
  if(month)found.push(m[3]+'-'+String(month).padStart(2,'0')+'-'+m[1].padStart(2,'0'));
 }
 return found.filter(d=>{
  const t=new Date(d+'T00:00:00Z');return !Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===d;
 });
}
const allKeys='status,language,action,target,property,request,contractor,amountCents,description,day'.split(',').sort().join(',');
const copied=(q,d,fields)=>fields.every(k=>safeText(d[k])&&exact(d[k],q));
const otherNames=(rows,q,chosen,field)=>rows.some(r=>r[field]&&r[field]!==chosen&&r[field].length>3&&exact(r[field],q));
/**
 * Returns an existing parser's source-grounded canonical command, NOT a model
 * invocation or mutation. Only three explicit write tools are bridged here.
 * Unsupported, multi-step, conditional and unverified requests fail closed.
 */
/** @returns {{status:'clarify',answer:string}|{status:'ready',kind:'managed'|'financial'|'extended',action:string,command:string}} */
export function bridgePropertyWorkflow(d,question,data,today){
 if(!d||d.status!=='workflow'||Object.keys(d).sort().join(',')!==allKeys||!['en','af','zu','st'].includes(d.language)||!['managed_expense','deposit_receipt','ext_booking'].includes(d.action))
  return fail('That action does not match an approved tool schema.');
 const q=String(question??'').normalize('NFKC');
 if(q.length>500||hazards.test(q))return fail('Please give one completed, unconditional task. If a date, approval or second task matters, specify it before reviewing.');
 const dates=datesIn(q),todayWord=/\b(?:today|vandag|namuhla|kajeno)\b/iu.test(q);
 if(d.action!=='ext_booking'&&(dates.length>1||dates.some(v=>v!==today)||!isNull(d.day)&&d.day!==today))
  return fail('Please provide a current-date instruction, or use the workspace form for a different date.');
 if(d.action!=='ext_booking'&&/\b(?:last|previous|next|ago|before|after|verlede|vorige|volgende)\b/iu.test(q))
  return fail('Please clarify the date; this workflow can only prepare a current-day preview.');
 if(d.action==='ext_booking'){
  // Models sometimes include the ordinary word "repair"/"herstelwerk" after
  // the exact job title. Resolve only one explicitly named, workspace-scoped
  // job. Never use a semantic or fuzzy substitute for an unmentioned title.
  const jobs=(data.requests??[]).filter(r=>safeText(r.title)&&exact(r.title,q)&&
    (d.request===r.title||[r.title+' repair',r.title+' herstelwerk',r.title+' repair job'].some(v=>v.toLowerCase()===String(d.request).toLowerCase()))&&
    (data.sites??[]).some(s=>s.id===r.site_id&&s.name===d.property));
  if(!isNull(d.amountCents)||!isNull(d.description)||!isNull(d.target)||!copied(q,d,['property','contractor','request'])||otherNames(data.sites??[],q,d.property,'name')||otherNames(data.contractors??[],q,d.contractor,'display_name')||jobs.length!==1)
   return fail('Identify one recorded property, maintenance request and contractor.');
  if(typeof d.day!=='string'||dates.length!==1||dates[0]!==d.day)
   return fail('Specify one exact booking date and contractor; no visit has been requested.');
  if(!/\b(?:book|request|visit|come|repair|vra|cela|kopa|aza|tla|kom)\b/iu.test(q))
   return fail('Confirm whether you want to request a contractor visit.');
  return {status:'ready',kind:'extended',action:d.action,command:'Book contractor '+d.contractor+' for '+jobs[0].title+' at '+d.property+' on '+d.day};
 }
 const amounts=[...q.matchAll(rand)].map(m=>cents(m[0]));
 if(amounts.length!==1||amounts[0]===null||amounts[0]!==d.amountCents)
  return fail('I need one exact amount, with no additional amounts or currency ambiguity.');
 if(d.action==='managed_expense'){
  if(!isNull(d.target)||!isNull(d.contractor)||!isNull(d.request)||!copied(q,d,['property','description'])||otherNames(data.sites??[],q,d.property,'name'))
   return fail('Specify one exact property and an expense description copied from your request.');
  if(!/(?:expense|spent|paid|cost|log|record|capture|uitgawe|uitgawes|betaal|se[eë]lmiddel|izindleko|ngikhokhe|lefile|ditshenyehelo|ngola|teken|bhala)/iu.test(q))
   return fail('Please confirm that this is an incurred expense, not a future quote.');
  return {status:'ready',kind:'managed',action:d.action,command:'Record a real expense of '+displayed(d.amountCents)+' for '+d.description+' at '+d.property};
 }
 if(!isNull(d.property)||!isNull(d.contractor)||!isNull(d.request)||!isNull(d.description)||!copied(q,d,['target'])||otherNames(data.tenants??[],q,d.target,'name'))
  return fail('Specify one exact tenant for the deposit received.');
 if(!/\b(?:deposit|deposito|diphozithi|idiphozithi|dip[oó]siti|isibambiso)\b/iu.test(q)||
    !/\b(?:received|receive|receipt|capture|record|log|ontvang|sithole|fumane|ngola|qopha|teken)\b/iu.test(q))
  return fail('Please confirm that the security deposit has actually been received.');
 return {status:'ready',kind:'financial',action:d.action,command:'Record a deposit receipt of '+displayed(d.amountCents)+' for '+d.target};
}
