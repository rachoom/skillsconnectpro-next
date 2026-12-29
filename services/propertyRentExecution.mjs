import {unsafePilotAction} from './propertyActionSafety.mjs';
// Phase 2: a proposal planner, not an execution authority. The database owns
// amounts, permissions, freshness, duplicate protection and confirmed writes.
const max=99999999999;
const norm=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-ZA');
const trim=s=>s.trim().replace(/[.!?]+$/,'').trim();
const num='(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?';
const money='(?:R\\s*'+num+'|ZAR\\s*'+num+'|'+num+'\\s+rand)';
const moneyRE=new RegExp('(?<![\\p{L}\\d.,-])'+money+'(?![\\d.,])','giu');
const cents=s=>{
 const v=norm(s).replace(/^(?:zar|r)\s*/,'').replace(/\s+rand$/,'').replaceAll(',','');
 if(!/^\d+(?:\.\d{1,2})?$/.test(v))return null;
 const [w,f='']=v.split('.');
 const n=Number(w)*100+Number(f.padEnd(2,'0'));
 return Number.isSafeInteger(n)&&n>=0&&n<=max?n:null;
};
// isiZulu joins a copulative prefix and currency with a hyphen.
// Preserve a following minus sign so negative amounts can never pass.
const moneyText=q=>q.replace(/\bengu-(?=R\s*\d)/giu,' ')
 // Only an explicit rand amount with 1-2 trailing comma digits is decimal.
 // Preserve US grouping and malformed separators for independent rejection.
 .replace(/(?<=\d)[.,](?=\s|$)/gu,' ')
 .replace(/(?<![\p{L}\d.,-])((?:R|ZAR)\s*\d+),(\d{1,2})(?![\d.,])/giu,'$1.$2');
const currencyAmounts=q=>[...moneyText(q).matchAll(moneyRE)].map(m=>cents(m[0]));
const targetAlias=/^(?:my |our |the )?(?:designated |authorised |authorized )?(?:test|pilot|demo) tenant$/i;
// Only explicit test-tenant references can map to this alias. The grant,
// tenancy ID, original target, independent amounts and confirmation still apply.
export const testReference=/^(?:my (?:toets ?huurder)|(?:ku|u)mqashi wami wokuhlola|mohiri [ow]a ka [ow]a teko)$/iu;
export const isPilotTenantAlias=t=>targetAlias.test(norm(t))||testReference.test(norm(t));
const actionVerbs=/\b(?:generate|create|post|raise|charge|record|log|capture|register|enter|add|book|apply|note|put|reflect|acknowledge|update|opdateer|bywerk|rekot[ae]|ngolisa|u?qoph[ae]|faka|teken|boek|registreer)\b/i;
const moneyWords=/\b(?:rent|rental|receipt|receipts|received|payment|payments|paid|ukhokhe|lefile|irenti|yerenti|rente|tefo|inkokhelo|huurgeld|huur|betaling|betaal|ontvang)\b/i;
// A positive statement of an already received payment is not a request to
// transfer money. Route it to the model for review; never execute it directly.
const reportedReceipt=q=>!/[?]/.test(q)&&!/^\s*(?:did|has|have|was|were|is|how|what|when|who|which|whether|show|check|view|tell|list|hoeveel|het|is|wanneer|wie|watter|ke mang|bokae)\b/i.test(q)&&
 /\b(?:paid (?:me|us|(?:the |their |his |her )?rent(?:al)?|R\s*\d+)|(?:has|have) paid|made (?:an? |the )?(?:R\s*[\d,.]+\s+)?(?:monthly )?(?:rent(?:al)? )?payment|(?:I|we) received|(?:gave|handed) (?:me|us) (?:R\s*\d+|(?:the |their |his |her )?rent)|rent(?:al)? payment (?:came in|was received)|(?:het|reeds) (?:my |ons )?betaal|het [^.!?;]{0,80}\bbetaal|ukhokhe|lefile|betaal (?:my|ons|huur|huurgeld|R\s*\d+)|(?:het|reeds) ontvang)\b/i.test(q);
const rentVerb=/\b(?:generate|create|post|raise|charge|apply|hef|skep)\b/i;
const receiptVerb=/\b(?:record|log|capture|register|enter|add|book|note|put|reflect|acknowledge|rekot[ae]|ngolisa|u?qoph[ae]|faka|teken|boek|registreer)\b/i;
const receiptWords=/\b(?:receipt|received|payment|paid|tefo|inkokhelo|betaling|ontvang|betaal|ukhokhe|lefile)\b/i;
const rentWords=/\b(?:rent|rental|irenti|yerenti|rente|huurgeld)\b/i;
const leaseCue=/\b(?:this month(?:'s)?|current month(?:'s)?|monthly|agreed|lease|contractual)\b/i;
const blocked=/\b(?:evict|terminate|close|archive|suspend|invite|contact|text|call|publish|export|download|email|whatsapp|cancel|not|never|don't|dont|without|if|unless|hypothetical|imagine|suppose|instead|maybe|or|undo|reverse|refund|delete|remove|transfer|send|message|email|whatsapp|notify|approve|schedule|pay|change|adjust|cancel|waive|credit|discount|deposit|arrears fee|late fee|yesterday|tomorrow|last|previous|next|ago|backdate|future|january|february|march|april|may|june|july|august|september|october|november|december|usd|eur|gbp|dollars?|euros?|pounds?)\b|\b\d{4}-\d{1,2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|[$€£]/i;
const badTarget=/\b(?:and|then|also|plus|or|except|for|today|month|received|payment|rent|balance|ignore|permission)\b/i;
const goodTarget=t=>typeof t==='string'&&t.length>0&&t.length<=160&&/^[\p{L}\p{N} ./'’_-]+$/u.test(t)&&!badTarget.test(t)&&!/^\d+$/.test(t);
/** @typedef {{status:'action',rent:number|'lease',receipt:number,target:string,expected:number|null}} RentDraft */
/** @typedef {{status:'clarify',message:string}} Clarification */
/** @param {number|'lease'} rent @param {number} receipt @param {string} target @param {number|null} expected @returns {RentDraft} */
const action=(rent,receipt,target,expected=null)=>({status:'action',rent,receipt,target,expected});
/** @param {string} message @returns {Clarification} */
const clarification=message=>({status:'clarify',message});
const blockedMessage='I can only prepare current-month rent and a receipt actually received today, for a permitted tenancy. Separate other instructions or dates. No changes made.';
const generalMessage='Please specify the tenant and the rent or payment instruction. For a receipt, include the exact rand amount. No changes made.';
const receiptPattern=new RegExp('^(?:record|log|capture|register|enter|add|book) (?:an? |the )?(?:(?:rent(?:al)? )?(?:payment|receipt) (?:of|for) ('+money+')|('+money+') (?:as (?:an? )?)?(?:rent(?:al)? payment|payment(?: received)?|receipt|received|rent received))(?: today)?$','i');
const chargeAmount=new RegExp('^(?:generate|create|post|raise|charge|apply) (?:an? |the )?('+money+') (?:in )?(?:rent(?:al)?(?: charge)?)(?: (?:this month|for this month))?$','i');
const leasePattern=/^(?:generate|create|post|raise|charge|apply) (?:the )?(?:(?:this month'?s|current month'?s|agreed|monthly|contractual|lease) rent(?:al)?(?: charge)?|rent(?:al)?(?: charge)? (?:this month|for this month|at the agreed amount))$/i;
const balanceTail=/(?:[,.]?\s+(?:and|then|and then)\s+(?:show|tell|give|calculate|check|see)\s+(?:me\s+)?(?:the\s+)?(?:(?:new|updated|remaining|outstanding|current|resulting|rental|rent|account)\s+){0,4}balance(?:\s+(?:afterwards|afterward|after recording|after that))?)$/i;
const expectedTail=new RegExp('(?:[,.]?\\s+(?:and|then)\\s+(?:see|show)\\s+('+money+')\\s+outstanding)$','i');

// A completed receipt may be described naturally, rather than as "record R...".
// Match bounded single-tenant statements locally without charging AI tokens.
// This prepares a preview ONLY; permission, lease identity, amount, deduplication
// and explicit confirmation remain enforced by the database.
const spokenReceiptTail='(?: (?:please )?(?:update|record|reflect) (?:the |his |her |their )?(?:(?:rent|rental) )?account)?';
const spokenGiven=new RegExp('^(.+?) (?:has (?:just )?given|have (?:just )?given|gave|has (?:just )?paid|have (?:just )?paid|paid|handed) (?:me |us )?('+money+')(?: (?:towards?|for|against) (?:their |his |her |the )?(?:rent|rental)(?: account)?)?(?: today)?'+spokenReceiptTail+'
 * @param {string} question @returns {RentDraft|Clarification|{status:'read'|'plan'}} */
export function parsePilotRentInstruction(question) {
 let q=norm(question).replace(/[’]/g,"'");
 const spoken=naturalReceivedReceipt(q);
 if((!actionVerbs.test(q)&&!reportedReceipt(q)&&!spoken)||!moneyWords.test(q))return {status:'read'};
 // A read-only question like "show payments recorded" is not a write instruction.
 if(/^(?:show|list|check|view|what|which|how much|who|tell me|give me|summarise|summarize)\b/i.test(q)&&!/^.+\b(?:and|then)\s+(?:record|generate|charge|capture|post)\b/i.test(q))return {status:'read'};
 if(unsafePilotAction(q)||blocked.test(q)||/\b(?:januarie|februarie|maart|mei|junie|julie|augustus|oktober|desember|verlede|vorige|volgende|later|earlier|weeks? (?:back|ago)|days? back|pending|promised|expected to pay)\b/i.test(q)||/\b(?:how to|how do i|how can i|what would happen|test whether)\b/i.test(q))return clarification(blockedMessage);
 // A payment is not a rent charge. An amount-free payment instruction must
 // never be converted into an agreed monthly charge by the planner.
 if(spoken)return spoken;
 if(receiptWords.test(q)&&!currencyAmounts(q).length)return clarification('Do you want to view the total payments already recorded, generate the rent charge due, or record a payment actually received? For a receipt, specify the exact amount received today. For a report, include the full tenant name and property / unit if names are shared. This pilot can only write to the designated test tenant. No changes made.');
 q=trim(q).replace(/^(?:thabo[, ]+)?(?:(?:could|can|would|will) you (?:please )?|please )?/,'');
 // The original compound format may state the expected figure before the target.
 q=q.replace(/\brent(?:al)?(?: charge)? for this month\b/g,'this month\'s rent').replace(/\b(?:and then)\b/g,'and');
 let expected=null;
 q=q.replace(balanceTail,'');
 const m=q.match(/\s+for\s+(.+)$/i);
 if(m){
  let target=trim(m[1].replace(balanceTail,''));
  // A target followed by a date is still today's receipt, never a change of date.
  target=target.replace(/ today$/,'');
  let prefix=trim(q.slice(0,m.index)).replace(balanceTail,'');
  const x=prefix.match(expectedTail);
  if(x){expected=cents(x[1]);prefix=trim(prefix.slice(0,x.index));}
  // Remove sentence punctuation before a shared "for" clause.
  const pieces=prefix.split(/,?\s+(?:and|then)\s+|,\s+(?=(?:record|log|capture|register|enter|add|book)\b)/i).map(trim);
  let rent=0,receipt=0,ok=pieces.length>=1&&pieces.length<=2&&goodTarget(target);
  for(const part of pieces){
   const p=part.match(receiptPattern),r=part.match(chargeAmount);
   if(p&&receipt===0){receipt=cents(p[1]??p[2]);if(!receipt)ok=false;}
   else if(r&&rent===0){rent=cents(r[1]);if(!rent)ok=false;}
   else if(leasePattern.test(part)&&rent===0){rent='lease';}
   else ok=false;
  }
  if(ok&&(rent||receipt))return action(rent,receipt,target,expected);
 }
 // Unknown phrasing is handed to a bounded planner, with independent checks
 // before any proposal. Negative, conditional and unsupported requests stop above.
 return {status:'plan'};
}

const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const mentions=(q,t)=>(' '+norm(q).replace(/[^\p{L}\p{N}]+/gu,' ')+' ').includes(' '+norm(t).replace(/[^\p{L}\p{N}]+/gu,' ')+' ');
/** Exact structured output; no model-supplied IDs, dates, balances or success claims.
 * @param {string} raw @param {string} question @returns {Clarification|{status:'suggest',draft:RentDraft}} */
export function validateRentDraft(raw,question){
 let d;
 try{if(typeof raw!=='string'||raw.length>1400)return clarification(generalMessage);d=JSON.parse(raw);}catch{return clarification(generalMessage);}
 if(!d||typeof d!=='object'||Array.isArray(d)||d.status!=='action'||Object.keys(d).sort().join(',')!=='expected,receipt,rent,status,target')return clarification(generalMessage);
 if(parsePilotRentInstruction(question).status!=='plan'||!goodTarget(d.target)||!mentions(question,d.target)||!((integer(d.rent))||d.rent==='lease')||!integer(d.receipt)||!(d.expected===null||integer(d.expected))||!(d.rent||d.receipt))return clarification(generalMessage);
 // Every monetary literal must be accounted for; never infer money or silently swap amounts.
 const actual=currencyAmounts(question).sort((a,b)=>a-b),claimed=[...(typeof d.rent==='number'&&d.rent>0?[d.rent]:[]),...(d.receipt>0?[d.receipt]:[]),...(d.expected!==null?[d.expected]:[])].sort((a,b)=>a-b);
 if(/\d/u.test(moneyText(question).replace(moneyRE,'').replace(d.target,''))||actual.some(n=>n===null)||JSON.stringify(actual)!==JSON.stringify(claimed))return clarification(generalMessage);
 if(/\b(?:my |our |the )(?:designated |authorised |authorized )?(?:test|pilot|demo) tenant\b|\bmy toets ?huurder\b|\bmohiri [ow]a ka [ow]a teko\b|\b(?:ku|u)mqashi wami wokuhlola\b/iu.test(question)&&!isPilotTenantAlias(d.target))return clarification('The request includes a designated test tenancy; please name just one tenancy. No changes made.');
 if(d.rent&&!d.receipt&&receiptWords.test(question))return clarification('A payment is not a rent charge. Please specify the exact receipt amount or separately request the rent charge. No changes made.');
 if(d.rent&&(!rentVerb.test(question)||!rentWords.test(question)||(d.rent==='lease'&&!leaseCue.test(question))))return clarification(generalMessage);
 if(d.receipt&&((!receiptVerb.test(question)&&!reportedReceipt(question))||(!receiptWords.test(question)&&!reportedReceipt(question))||/\b(?:will|going to|intend to|due to|not yet|might|may|could|would) (?:pay|receive)\b/i.test(question)))return clarification(generalMessage);
 // For two explicit money actions, independent clause binding is required. If
 // the local grammar could not verify both, ask rather than let a model swap them.
 if(d.rent&&d.receipt)return clarification('Please state the rent charge and receipt separately with their amounts and the same tenant. No changes made.');
 // Only the deterministic parser can bind an expected balance to its clause.
 if(d.expected!==null)return clarification(generalMessage);
 // A clarification-only return is deliberate for fallback interpretations:
 // the person must assent to the model's interpretation by submitting the
 // suggested precise instruction. No RPC is invoked on a model's proposal.
 return {status:'suggest',draft:action(d.rent,d.receipt,testReference.test(norm(d.target))?'my test tenant':trim(d.target),d.expected)};
}
export function rentPlanningInstruction(){
 return 'Interpret only a user request to prepare a current-month rent charge and/or record a receipt actually received today. No other operations, no writes, no tool invocation. Reply with JSON only: {"status":"action","target":"verbatim tenant or unit reference from question","rent":0,"receipt":0,"expected":null}. Values are integer ZAR cents; rent may be "lease" only for a specifically requested current-month agreed rent. Do not infer money, target, date or additional requests. Expected is an explicitly stated expected outstanding amount, only if supplied. Use {"status":"clarify"} for ambiguity, read-only, negative, conditional, unsupported, historical, multi-tenant, or other instructions. The user will review a restated instruction before the application prepares a confirmation. Never claim that any action occurred.';
}
const fmt=n=>'R'+(n/100).toFixed(2);
export function suggestRentCommand(d){
 const a=[];
 if(d.rent)a.push(d.rent==='lease'?"Generate this month's rent":'Generate '+fmt(d.rent)+' rent');
 if(d.receipt)a.push('record '+fmt(d.receipt)+' received');
 if(d.expected!==null)a.push('see '+fmt(d.expected)+' outstanding');
 return a.join(' and ')+' for '+d.target;
}

/** The configured ID is server-only and independent of the model. The DB still
 * checks the actual grant/name, role, tenant, active date and ledger lock.
 * @param {any} data @param {string} target @param {string} date @param {string} allowedId
 * @returns {{error:string,id?:never,leaseRent?:never}|{id:string,leaseRent:number|null,error?:never}} */
export function resolvePilotTenancy(data,target,date,allowedId,allowReal=false){
 const rows=data.tenancies.flatMap(t=>{
  const n=data.tenants.find(x=>x.id===t.tenant_id),u=data.units.find(x=>x.id===t.unit_id&&!x.archived_at),s=data.sites.find(x=>x.id===u?.site_id&&!x.archived_at);
  return n&&u&&s?[{t,n,u,s,active:!!t.starts_on&&t.starts_on<=date&&(!t.ends_on||t.ends_on>=date)}]:[];
 });
 let allowed=rows.find(r=>r.t.id===allowedId);
 if(!allowed)return {error:'The designated test tenancy is not available. Check the pilot configuration.'};
 const value=norm(target.replace(/^the tenant in\s+/i,''));
 if(!isPilotTenantAlias(value)){
  // Exact qualified names take precedence. Partial first names have to be
  // unique across all current tenancies; never silently choose a match.
  const aliases=r=>[r.n.name,r.u.name,r.s.name+' / '+r.u.name,r.n.name+' / '+r.s.name+' / '+r.u.name].map(norm);
  const exact=rows.filter(r=>aliases(r).includes(value));
  const matched=exact.length?exact:rows.filter(r=>norm(r.n.name).split(' ')[0]===value);
  const directoryMatches=data.tenants.filter(n=>norm(n.name)===value||norm(n.name).split(' ')[0]===value);
  // Duplicate directory names must be resolved even if only one has an active tenancy.
  if(allowReal&&directoryMatches.length>1){
   const linked=rows.filter(r=>directoryMatches.some(n=>n.id===r.n.id));
   if(!linked.length)return {error:'More than one directory record matches that name, and none is linked to a tenancy. Open Leases & occupancy, assign the correct person to a property and unit, and confirm the lease dates before recording rent. No changes made.'};
   const choices=linked.map(r=>r.n.name+' / '+r.s.name+' / '+r.u.name);
   return {error:'More than one tenant matches that name. Specify the property and unit'+(choices.length?': '+[...new Set(choices)].join('; '):'')+'. No changes made.'};
  }
  const current=matched.filter(r=>r.active);
  const selected=current.length?current:matched;
  if(selected.length!==1){
   const directoryMatches=data.tenants.filter(n=>norm(n.name)===value||norm(n.name).split(' ')[0]===value);
   if(selected.length||directoryMatches.length>1)return {error:'More than one tenancy matches that name. Specify the full tenant name, property and unit in Leases & occupancy before recording rent. No changes made.'};
   if(directoryMatches.length)return {error:'This person is registered in your Tenant directory but has no linked tenancy. Open Leases & occupancy and assign the tenant to the correct property and unit, with verified lease dates. Then try again. No changes made.'};
   return {error:'No tenancy matches that reference. Check the full tenant name and Leases & occupancy. For the designated test tenant, you can say “my test tenant”. No changes made.'};
  }
  if(selected[0].t.id!==allowedId&&!allowReal)return {error:'Rental actions remain restricted to the designated test tenant. To record a real tenant payment, open the rental ledger and use Record payment / charge.'};
  if(allowReal)allowed=selected[0];
 }
 if(!allowed.active)return {error:allowReal?'The selected tenancy is not active today. Check its start and end dates under Leases & occupancy before recording rent. No changes made.':'The designated test tenancy is not active today. Review its dates in the tenancy record before asking to record rent or a receipt.'};
 const lease=Number(allowed.t.rent_cents);
 return {id:allowed.t.id,leaseRent:integer(lease)&&lease>0?lease:null};
}
/** Final conversion into the existing prepare RPC's fixed integer arguments.
 * @param {RentDraft} draft @param {any} data @param {string} date @param {string} allowedId
 * @returns {{error:string,id?:never,rent?:never,receipt?:never,expected?:never}|{id:string,rent:number,receipt:number,expected:number|null,error?:never}} */
export function rentProposalArgs(draft,data,date,allowedId,allowReal=false){
 const match=resolvePilotTenancy(data,draft.target,date,allowedId,allowReal);
 if(match.error)return {error:match.error};
 const rent=draft.rent==='lease'?match.leaseRent:draft.rent;
 if(rent===null||!integer(rent)||!integer(draft.receipt)||(!rent&&!draft.receipt))return {error:'The agreed rent or receipt amount could not be verified. Review the tenancy record.'};
 if(rent&&rent!==match.leaseRent)return {error:'The requested rent differs from the agreed lease amount. Review the tenancy record.'};
 if(!match.id)return {error:'The designated tenancy could not be verified.'};
 // Mirror the database's conservative same-day check even for model drafts.
 // This is an early warning only; both prepare and confirm still check under lock.
 if(draft.receipt>0&&data.ledger?.some(e=>e.tenancy_id===match.id&&e.kind==='payment'&&e.effective_on===date&&Number(e.amount_cents)===-draft.receipt))
  return {error:'A matching receipt is already recorded today. Review the rental ledger; use the manual form only for a genuinely separate receipt.'};
 return {id:match.id,rent,receipt:draft.receipt,expected:draft.expected};
}
,'iu');
const spokenMade=new RegExp('^(.+?) (?:has (?:just )?made|have (?:just )?made|made) ('+money+') (?:monthly )?(?:rent(?:al)? )?payment(?: today)?'+spokenReceiptTail+'
 * @param {string} question @returns {RentDraft|Clarification|{status:'read'|'plan'}} */
export function parsePilotRentInstruction(question) {
 let q=norm(question).replace(/[’]/g,"'");
 if((!actionVerbs.test(q)&&!reportedReceipt(q))||!moneyWords.test(q))return {status:'read'};
 // A read-only question like "show payments recorded" is not a write instruction.
 if(/^(?:show|list|check|view|what|which|how much|who|tell me|give me|summarise|summarize)\b/i.test(q)&&!/^.+\b(?:and|then)\s+(?:record|generate|charge|capture|post)\b/i.test(q))return {status:'read'};
 if(unsafePilotAction(q)||blocked.test(q)||/\b(?:januarie|februarie|maart|mei|junie|julie|augustus|oktober|desember|verlede|vorige|volgende|later|earlier|weeks? (?:back|ago)|days? back|pending|promised|expected to pay)\b/i.test(q)||/\b(?:how to|how do i|how can i|what would happen|test whether)\b/i.test(q))return clarification(blockedMessage);
 // A payment is not a rent charge. An amount-free payment instruction must
 // never be converted into an agreed monthly charge by the planner.
 if(receiptWords.test(q)&&!currencyAmounts(q).length)return clarification('Do you want to view the total payments already recorded, generate the rent charge due, or record a payment actually received? For a receipt, specify the exact amount received today. For a report, include the full tenant name and property / unit if names are shared. This pilot can only write to the designated test tenant. No changes made.');
 q=trim(q).replace(/^(?:thabo[, ]+)?(?:(?:could|can|would|will) you (?:please )?|please )?/,'');
 // The original compound format may state the expected figure before the target.
 q=q.replace(/\brent(?:al)?(?: charge)? for this month\b/g,'this month\'s rent').replace(/\b(?:and then)\b/g,'and');
 let expected=null;
 q=q.replace(balanceTail,'');
 const m=q.match(/\s+for\s+(.+)$/i);
 if(m){
  let target=trim(m[1].replace(balanceTail,''));
  // A target followed by a date is still today's receipt, never a change of date.
  target=target.replace(/ today$/,'');
  let prefix=trim(q.slice(0,m.index)).replace(balanceTail,'');
  const x=prefix.match(expectedTail);
  if(x){expected=cents(x[1]);prefix=trim(prefix.slice(0,x.index));}
  // Remove sentence punctuation before a shared "for" clause.
  const pieces=prefix.split(/,?\s+(?:and|then)\s+|,\s+(?=(?:record|log|capture|register|enter|add|book)\b)/i).map(trim);
  let rent=0,receipt=0,ok=pieces.length>=1&&pieces.length<=2&&goodTarget(target);
  for(const part of pieces){
   const p=part.match(receiptPattern),r=part.match(chargeAmount);
   if(p&&receipt===0){receipt=cents(p[1]??p[2]);if(!receipt)ok=false;}
   else if(r&&rent===0){rent=cents(r[1]);if(!rent)ok=false;}
   else if(leasePattern.test(part)&&rent===0){rent='lease';}
   else ok=false;
  }
  if(ok&&(rent||receipt))return action(rent,receipt,target,expected);
 }
 // Unknown phrasing is handed to a bounded planner, with independent checks
 // before any proposal. Negative, conditional and unsupported requests stop above.
 return {status:'plan'};
}

const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const mentions=(q,t)=>(' '+norm(q).replace(/[^\p{L}\p{N}]+/gu,' ')+' ').includes(' '+norm(t).replace(/[^\p{L}\p{N}]+/gu,' ')+' ');
/** Exact structured output; no model-supplied IDs, dates, balances or success claims.
 * @param {string} raw @param {string} question @returns {Clarification|{status:'suggest',draft:RentDraft}} */
export function validateRentDraft(raw,question){
 let d;
 try{if(typeof raw!=='string'||raw.length>1400)return clarification(generalMessage);d=JSON.parse(raw);}catch{return clarification(generalMessage);}
 if(!d||typeof d!=='object'||Array.isArray(d)||d.status!=='action'||Object.keys(d).sort().join(',')!=='expected,receipt,rent,status,target')return clarification(generalMessage);
 if(parsePilotRentInstruction(question).status!=='plan'||!goodTarget(d.target)||!mentions(question,d.target)||!((integer(d.rent))||d.rent==='lease')||!integer(d.receipt)||!(d.expected===null||integer(d.expected))||!(d.rent||d.receipt))return clarification(generalMessage);
 // Every monetary literal must be accounted for; never infer money or silently swap amounts.
 const actual=currencyAmounts(question).sort((a,b)=>a-b),claimed=[...(typeof d.rent==='number'&&d.rent>0?[d.rent]:[]),...(d.receipt>0?[d.receipt]:[]),...(d.expected!==null?[d.expected]:[])].sort((a,b)=>a-b);
 if(/\d/u.test(moneyText(question).replace(moneyRE,'').replace(d.target,''))||actual.some(n=>n===null)||JSON.stringify(actual)!==JSON.stringify(claimed))return clarification(generalMessage);
 if(/\b(?:my |our |the )(?:designated |authorised |authorized )?(?:test|pilot|demo) tenant\b|\bmy toets ?huurder\b|\bmohiri [ow]a ka [ow]a teko\b|\b(?:ku|u)mqashi wami wokuhlola\b/iu.test(question)&&!isPilotTenantAlias(d.target))return clarification('The request includes a designated test tenancy; please name just one tenancy. No changes made.');
 if(d.rent&&!d.receipt&&receiptWords.test(question))return clarification('A payment is not a rent charge. Please specify the exact receipt amount or separately request the rent charge. No changes made.');
 if(d.rent&&(!rentVerb.test(question)||!rentWords.test(question)||(d.rent==='lease'&&!leaseCue.test(question))))return clarification(generalMessage);
 if(d.receipt&&((!receiptVerb.test(question)&&!reportedReceipt(question))||(!receiptWords.test(question)&&!reportedReceipt(question))||/\b(?:will|going to|intend to|due to|not yet|might|may|could|would) (?:pay|receive)\b/i.test(question)))return clarification(generalMessage);
 // For two explicit money actions, independent clause binding is required. If
 // the local grammar could not verify both, ask rather than let a model swap them.
 if(d.rent&&d.receipt)return clarification('Please state the rent charge and receipt separately with their amounts and the same tenant. No changes made.');
 // Only the deterministic parser can bind an expected balance to its clause.
 if(d.expected!==null)return clarification(generalMessage);
 // A clarification-only return is deliberate for fallback interpretations:
 // the person must assent to the model's interpretation by submitting the
 // suggested precise instruction. No RPC is invoked on a model's proposal.
 return {status:'suggest',draft:action(d.rent,d.receipt,testReference.test(norm(d.target))?'my test tenant':trim(d.target),d.expected)};
}
export function rentPlanningInstruction(){
 return 'Interpret only a user request to prepare a current-month rent charge and/or record a receipt actually received today. No other operations, no writes, no tool invocation. Reply with JSON only: {"status":"action","target":"verbatim tenant or unit reference from question","rent":0,"receipt":0,"expected":null}. Values are integer ZAR cents; rent may be "lease" only for a specifically requested current-month agreed rent. Do not infer money, target, date or additional requests. Expected is an explicitly stated expected outstanding amount, only if supplied. Use {"status":"clarify"} for ambiguity, read-only, negative, conditional, unsupported, historical, multi-tenant, or other instructions. The user will review a restated instruction before the application prepares a confirmation. Never claim that any action occurred.';
}
const fmt=n=>'R'+(n/100).toFixed(2);
export function suggestRentCommand(d){
 const a=[];
 if(d.rent)a.push(d.rent==='lease'?"Generate this month's rent":'Generate '+fmt(d.rent)+' rent');
 if(d.receipt)a.push('record '+fmt(d.receipt)+' received');
 if(d.expected!==null)a.push('see '+fmt(d.expected)+' outstanding');
 return a.join(' and ')+' for '+d.target;
}

/** The configured ID is server-only and independent of the model. The DB still
 * checks the actual grant/name, role, tenant, active date and ledger lock.
 * @param {any} data @param {string} target @param {string} date @param {string} allowedId
 * @returns {{error:string,id?:never,leaseRent?:never}|{id:string,leaseRent:number|null,error?:never}} */
export function resolvePilotTenancy(data,target,date,allowedId,allowReal=false){
 const rows=data.tenancies.flatMap(t=>{
  const n=data.tenants.find(x=>x.id===t.tenant_id),u=data.units.find(x=>x.id===t.unit_id&&!x.archived_at),s=data.sites.find(x=>x.id===u?.site_id&&!x.archived_at);
  return n&&u&&s?[{t,n,u,s,active:!!t.starts_on&&t.starts_on<=date&&(!t.ends_on||t.ends_on>=date)}]:[];
 });
 let allowed=rows.find(r=>r.t.id===allowedId);
 if(!allowed)return {error:'The designated test tenancy is not available. Check the pilot configuration.'};
 const value=norm(target.replace(/^the tenant in\s+/i,''));
 if(!isPilotTenantAlias(value)){
  // Exact qualified names take precedence. Partial first names have to be
  // unique across all current tenancies; never silently choose a match.
  const aliases=r=>[r.n.name,r.u.name,r.s.name+' / '+r.u.name,r.n.name+' / '+r.s.name+' / '+r.u.name].map(norm);
  const exact=rows.filter(r=>aliases(r).includes(value));
  const matched=exact.length?exact:rows.filter(r=>norm(r.n.name).split(' ')[0]===value);
  const directoryMatches=data.tenants.filter(n=>norm(n.name)===value||norm(n.name).split(' ')[0]===value);
  // Duplicate directory names must be resolved even if only one has an active tenancy.
  if(allowReal&&directoryMatches.length>1){
   const choices=matched.map(r=>r.n.name+' / '+r.s.name+' / '+r.u.name);
   return {error:'More than one tenant matches that name. Specify the property and unit'+(choices.length?': '+[...new Set(choices)].join('; '):'')+'.'};
  }
  const current=matched.filter(r=>r.active);
  const selected=current.length?current:matched;
  if(selected.length!==1){
   const directoryMatches=data.tenants.filter(n=>norm(n.name)===value||norm(n.name).split(' ')[0]===value);
   if(selected.length||directoryMatches.length>1)return {error:'More than one tenant or tenancy matches that name. Use the full recorded tenant name and property / unit for a report. The write pilot is limited to the designated test tenant.'};
   if(directoryMatches.length)return {error:'The tenant is in your directory, but no matching tenancy was found. The write pilot is limited to the designated test tenant; review leases & occupancy for other tenants.'};
   return {error:'No tenancy matches that reference. Enter the full recorded name or “my test tenant”. The write pilot is limited to the designated test tenant.'};
  }
  if(selected[0].t.id!==allowedId&&!allowReal)return {error:'Rental actions remain restricted to the designated test tenant. To record a real tenant payment, open the rental ledger and use Record payment / charge.'};
  if(allowReal)allowed=selected[0];
 }
 if(!allowed.active)return {error:'The designated test tenancy is not active today. Review its dates in the tenancy record before asking to record rent or a receipt.'};
 const lease=Number(allowed.t.rent_cents);
 return {id:allowed.t.id,leaseRent:integer(lease)&&lease>0?lease:null};
}
/** Final conversion into the existing prepare RPC's fixed integer arguments.
 * @param {RentDraft} draft @param {any} data @param {string} date @param {string} allowedId
 * @returns {{error:string,id?:never,rent?:never,receipt?:never,expected?:never}|{id:string,rent:number,receipt:number,expected:number|null,error?:never}} */
export function rentProposalArgs(draft,data,date,allowedId,allowReal=false){
 const match=resolvePilotTenancy(data,draft.target,date,allowedId,allowReal);
 if(match.error)return {error:match.error};
 const rent=draft.rent==='lease'?match.leaseRent:draft.rent;
 if(rent===null||!integer(rent)||!integer(draft.receipt)||(!rent&&!draft.receipt))return {error:'The agreed rent or receipt amount could not be verified. Review the tenancy record.'};
 if(rent&&rent!==match.leaseRent)return {error:'The requested rent differs from the agreed lease amount. Review the tenancy record.'};
 if(!match.id)return {error:'The designated tenancy could not be verified.'};
 // Mirror the database's conservative same-day check even for model drafts.
 // This is an early warning only; both prepare and confirm still check under lock.
 if(draft.receipt>0&&data.ledger?.some(e=>e.tenancy_id===match.id&&e.kind==='payment'&&e.effective_on===date&&Number(e.amount_cents)===-draft.receipt))
  return {error:'A matching receipt is already recorded today. Review the rental ledger; use the manual form only for a genuinely separate receipt.'};
 return {id:match.id,rent,receipt:draft.receipt,expected:draft.expected};
}
,'iu');
function naturalReceivedReceipt(q){
 if(q.includes(';'))return null;
 // Remove sentence punctuation, but NEVER the decimal point in a rand amount.
 const sentence=q.replace(/(?<=[\p{L}\d])[.!?](?=\s|$)/gu,' ').replace(/(?<=\p{L}),(?=\s)/gu,' ').replace(/\s+/g,' ').trim();
 const m=sentence.match(spokenGiven)??sentence.match(spokenMade);
 if(!m||!goodTarget(m[1]))return null;
 const received=cents(m[2]);
 return received? action(0,received,m[1]):null;
}

/** Parse independent action clauses, then resolve the shared target locally.
 * @param {string} question @returns {RentDraft|Clarification|{status:'read'|'plan'}} */
export function parsePilotRentInstruction(question) {
 let q=norm(question).replace(/[’]/g,"'");
 if((!actionVerbs.test(q)&&!reportedReceipt(q))||!moneyWords.test(q))return {status:'read'};
 // A read-only question like "show payments recorded" is not a write instruction.
 if(/^(?:show|list|check|view|what|which|how much|who|tell me|give me|summarise|summarize)\b/i.test(q)&&!/^.+\b(?:and|then)\s+(?:record|generate|charge|capture|post)\b/i.test(q))return {status:'read'};
 if(unsafePilotAction(q)||blocked.test(q)||/\b(?:januarie|februarie|maart|mei|junie|julie|augustus|oktober|desember|verlede|vorige|volgende|later|earlier|weeks? (?:back|ago)|days? back|pending|promised|expected to pay)\b/i.test(q)||/\b(?:how to|how do i|how can i|what would happen|test whether)\b/i.test(q))return clarification(blockedMessage);
 // A payment is not a rent charge. An amount-free payment instruction must
 // never be converted into an agreed monthly charge by the planner.
 if(receiptWords.test(q)&&!currencyAmounts(q).length)return clarification('Do you want to view the total payments already recorded, generate the rent charge due, or record a payment actually received? For a receipt, specify the exact amount received today. For a report, include the full tenant name and property / unit if names are shared. This pilot can only write to the designated test tenant. No changes made.');
 q=trim(q).replace(/^(?:thabo[, ]+)?(?:(?:could|can|would|will) you (?:please )?|please )?/,'');
 // The original compound format may state the expected figure before the target.
 q=q.replace(/\brent(?:al)?(?: charge)? for this month\b/g,'this month\'s rent').replace(/\b(?:and then)\b/g,'and');
 let expected=null;
 q=q.replace(balanceTail,'');
 const m=q.match(/\s+for\s+(.+)$/i);
 if(m){
  let target=trim(m[1].replace(balanceTail,''));
  // A target followed by a date is still today's receipt, never a change of date.
  target=target.replace(/ today$/,'');
  let prefix=trim(q.slice(0,m.index)).replace(balanceTail,'');
  const x=prefix.match(expectedTail);
  if(x){expected=cents(x[1]);prefix=trim(prefix.slice(0,x.index));}
  // Remove sentence punctuation before a shared "for" clause.
  const pieces=prefix.split(/,?\s+(?:and|then)\s+|,\s+(?=(?:record|log|capture|register|enter|add|book)\b)/i).map(trim);
  let rent=0,receipt=0,ok=pieces.length>=1&&pieces.length<=2&&goodTarget(target);
  for(const part of pieces){
   const p=part.match(receiptPattern),r=part.match(chargeAmount);
   if(p&&receipt===0){receipt=cents(p[1]??p[2]);if(!receipt)ok=false;}
   else if(r&&rent===0){rent=cents(r[1]);if(!rent)ok=false;}
   else if(leasePattern.test(part)&&rent===0){rent='lease';}
   else ok=false;
  }
  if(ok&&(rent||receipt))return action(rent,receipt,target,expected);
 }
 // Unknown phrasing is handed to a bounded planner, with independent checks
 // before any proposal. Negative, conditional and unsupported requests stop above.
 return {status:'plan'};
}

const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const mentions=(q,t)=>(' '+norm(q).replace(/[^\p{L}\p{N}]+/gu,' ')+' ').includes(' '+norm(t).replace(/[^\p{L}\p{N}]+/gu,' ')+' ');
/** Exact structured output; no model-supplied IDs, dates, balances or success claims.
 * @param {string} raw @param {string} question @returns {Clarification|{status:'suggest',draft:RentDraft}} */
export function validateRentDraft(raw,question){
 let d;
 try{if(typeof raw!=='string'||raw.length>1400)return clarification(generalMessage);d=JSON.parse(raw);}catch{return clarification(generalMessage);}
 if(!d||typeof d!=='object'||Array.isArray(d)||d.status!=='action'||Object.keys(d).sort().join(',')!=='expected,receipt,rent,status,target')return clarification(generalMessage);
 if(parsePilotRentInstruction(question).status!=='plan'||!goodTarget(d.target)||!mentions(question,d.target)||!((integer(d.rent))||d.rent==='lease')||!integer(d.receipt)||!(d.expected===null||integer(d.expected))||!(d.rent||d.receipt))return clarification(generalMessage);
 // Every monetary literal must be accounted for; never infer money or silently swap amounts.
 const actual=currencyAmounts(question).sort((a,b)=>a-b),claimed=[...(typeof d.rent==='number'&&d.rent>0?[d.rent]:[]),...(d.receipt>0?[d.receipt]:[]),...(d.expected!==null?[d.expected]:[])].sort((a,b)=>a-b);
 if(/\d/u.test(moneyText(question).replace(moneyRE,'').replace(d.target,''))||actual.some(n=>n===null)||JSON.stringify(actual)!==JSON.stringify(claimed))return clarification(generalMessage);
 if(/\b(?:my |our |the )(?:designated |authorised |authorized )?(?:test|pilot|demo) tenant\b|\bmy toets ?huurder\b|\bmohiri [ow]a ka [ow]a teko\b|\b(?:ku|u)mqashi wami wokuhlola\b/iu.test(question)&&!isPilotTenantAlias(d.target))return clarification('The request includes a designated test tenancy; please name just one tenancy. No changes made.');
 if(d.rent&&!d.receipt&&receiptWords.test(question))return clarification('A payment is not a rent charge. Please specify the exact receipt amount or separately request the rent charge. No changes made.');
 if(d.rent&&(!rentVerb.test(question)||!rentWords.test(question)||(d.rent==='lease'&&!leaseCue.test(question))))return clarification(generalMessage);
 if(d.receipt&&((!receiptVerb.test(question)&&!reportedReceipt(question))||(!receiptWords.test(question)&&!reportedReceipt(question))||/\b(?:will|going to|intend to|due to|not yet|might|may|could|would) (?:pay|receive)\b/i.test(question)))return clarification(generalMessage);
 // For two explicit money actions, independent clause binding is required. If
 // the local grammar could not verify both, ask rather than let a model swap them.
 if(d.rent&&d.receipt)return clarification('Please state the rent charge and receipt separately with their amounts and the same tenant. No changes made.');
 // Only the deterministic parser can bind an expected balance to its clause.
 if(d.expected!==null)return clarification(generalMessage);
 // A clarification-only return is deliberate for fallback interpretations:
 // the person must assent to the model's interpretation by submitting the
 // suggested precise instruction. No RPC is invoked on a model's proposal.
 return {status:'suggest',draft:action(d.rent,d.receipt,testReference.test(norm(d.target))?'my test tenant':trim(d.target),d.expected)};
}
export function rentPlanningInstruction(){
 return 'Interpret only a user request to prepare a current-month rent charge and/or record a receipt actually received today. No other operations, no writes, no tool invocation. Reply with JSON only: {"status":"action","target":"verbatim tenant or unit reference from question","rent":0,"receipt":0,"expected":null}. Values are integer ZAR cents; rent may be "lease" only for a specifically requested current-month agreed rent. Do not infer money, target, date or additional requests. Expected is an explicitly stated expected outstanding amount, only if supplied. Use {"status":"clarify"} for ambiguity, read-only, negative, conditional, unsupported, historical, multi-tenant, or other instructions. The user will review a restated instruction before the application prepares a confirmation. Never claim that any action occurred.';
}
const fmt=n=>'R'+(n/100).toFixed(2);
export function suggestRentCommand(d){
 const a=[];
 if(d.rent)a.push(d.rent==='lease'?"Generate this month's rent":'Generate '+fmt(d.rent)+' rent');
 if(d.receipt)a.push('record '+fmt(d.receipt)+' received');
 if(d.expected!==null)a.push('see '+fmt(d.expected)+' outstanding');
 return a.join(' and ')+' for '+d.target;
}

/** The configured ID is server-only and independent of the model. The DB still
 * checks the actual grant/name, role, tenant, active date and ledger lock.
 * @param {any} data @param {string} target @param {string} date @param {string} allowedId
 * @returns {{error:string,id?:never,leaseRent?:never}|{id:string,leaseRent:number|null,error?:never}} */
export function resolvePilotTenancy(data,target,date,allowedId,allowReal=false){
 const rows=data.tenancies.flatMap(t=>{
  const n=data.tenants.find(x=>x.id===t.tenant_id),u=data.units.find(x=>x.id===t.unit_id&&!x.archived_at),s=data.sites.find(x=>x.id===u?.site_id&&!x.archived_at);
  return n&&u&&s?[{t,n,u,s,active:!!t.starts_on&&t.starts_on<=date&&(!t.ends_on||t.ends_on>=date)}]:[];
 });
 let allowed=rows.find(r=>r.t.id===allowedId);
 if(!allowed)return {error:'The designated test tenancy is not available. Check the pilot configuration.'};
 const value=norm(target.replace(/^the tenant in\s+/i,''));
 if(!isPilotTenantAlias(value)){
  // Exact qualified names take precedence. Partial first names have to be
  // unique across all current tenancies; never silently choose a match.
  const aliases=r=>[r.n.name,r.u.name,r.s.name+' / '+r.u.name,r.n.name+' / '+r.s.name+' / '+r.u.name].map(norm);
  const exact=rows.filter(r=>aliases(r).includes(value));
  const matched=exact.length?exact:rows.filter(r=>norm(r.n.name).split(' ')[0]===value);
  const directoryMatches=data.tenants.filter(n=>norm(n.name)===value||norm(n.name).split(' ')[0]===value);
  // Duplicate directory names must be resolved even if only one has an active tenancy.
  if(allowReal&&directoryMatches.length>1){
   const choices=matched.map(r=>r.n.name+' / '+r.s.name+' / '+r.u.name);
   return {error:'More than one tenant matches that name. Specify the property and unit'+(choices.length?': '+[...new Set(choices)].join('; '):'')+'.'};
  }
  const current=matched.filter(r=>r.active);
  const selected=current.length?current:matched;
  if(selected.length!==1){
   const directoryMatches=data.tenants.filter(n=>norm(n.name)===value||norm(n.name).split(' ')[0]===value);
   if(selected.length||directoryMatches.length>1)return {error:'More than one tenant or tenancy matches that name. Use the full recorded tenant name and property / unit for a report. The write pilot is limited to the designated test tenant.'};
   if(directoryMatches.length)return {error:'The tenant is in your directory, but no matching tenancy was found. The write pilot is limited to the designated test tenant; review leases & occupancy for other tenants.'};
   return {error:'No tenancy matches that reference. Enter the full recorded name or “my test tenant”. The write pilot is limited to the designated test tenant.'};
  }
  if(selected[0].t.id!==allowedId&&!allowReal)return {error:'Rental actions remain restricted to the designated test tenant. To record a real tenant payment, open the rental ledger and use Record payment / charge.'};
  if(allowReal)allowed=selected[0];
 }
 if(!allowed.active)return {error:'The designated test tenancy is not active today. Review its dates in the tenancy record before asking to record rent or a receipt.'};
 const lease=Number(allowed.t.rent_cents);
 return {id:allowed.t.id,leaseRent:integer(lease)&&lease>0?lease:null};
}
/** Final conversion into the existing prepare RPC's fixed integer arguments.
 * @param {RentDraft} draft @param {any} data @param {string} date @param {string} allowedId
 * @returns {{error:string,id?:never,rent?:never,receipt?:never,expected?:never}|{id:string,rent:number,receipt:number,expected:number|null,error?:never}} */
export function rentProposalArgs(draft,data,date,allowedId,allowReal=false){
 const match=resolvePilotTenancy(data,draft.target,date,allowedId,allowReal);
 if(match.error)return {error:match.error};
 const rent=draft.rent==='lease'?match.leaseRent:draft.rent;
 if(rent===null||!integer(rent)||!integer(draft.receipt)||(!rent&&!draft.receipt))return {error:'The agreed rent or receipt amount could not be verified. Review the tenancy record.'};
 if(rent&&rent!==match.leaseRent)return {error:'The requested rent differs from the agreed lease amount. Review the tenancy record.'};
 if(!match.id)return {error:'The designated tenancy could not be verified.'};
 // Mirror the database's conservative same-day check even for model drafts.
 // This is an early warning only; both prepare and confirm still check under lock.
 if(draft.receipt>0&&data.ledger?.some(e=>e.tenancy_id===match.id&&e.kind==='payment'&&e.effective_on===date&&Number(e.amount_cents)===-draft.receipt))
  return {error:'A matching receipt is already recorded today. Review the rental ledger; use the manual form only for a genuinely separate receipt.'};
 return {id:match.id,rent,receipt:draft.receipt,expected:draft.expected};
}
