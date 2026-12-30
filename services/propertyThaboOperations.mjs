import {unsafePilotAction} from './propertyActionSafety.mjs';
// Deliberately narrow pilot tool registry: local, deterministic, no provider spend.
export const operationExamples=[
 'Generate a statement for my test tenant',
 'Create a test maintenance request for my test tenant: Leaking kitchen tap',
 'Register a test tenant named Naledi Demo',
 'Add a test unit named Flat 9 with rent R4500',
 'Record a test expense of R150 for Replacement tap'
];
const money='(R\\s*(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?)';
const cents=s=>{
 const n=s.replace(/^R\s*/i,'').replaceAll(',','').split('.');
 return Number(n[0])*100+Number((n[1]??'').padEnd(2,'0'));
};
const label=s=>{const t=s.trim().replace(/^Thabo Test /i,'');return /^[\p{L}\p{N}][\p{L}\p{N} ._-]{2,99}$/u.test(t)?'Thabo Test '+t:null;};
/** @type {{status:'clarify',message:string}} */
const clarification={status:'clarify',message:'For this controlled pilot, I can prepare one clearly labelled test operation at a time. Use one of these examples: '+operationExamples.join('; ')+'. No records changed.'};
/**
 * @param {string} question
 * @returns {{status:'statement'}|{status:'clarify',message:string}|{status:'prepare',action:string,values:{label:string,amountCents?:number}}|{status:'other'}|{status:'plan'}}
 */
export function parsePropertyOperation(question){
 const q=String(question).trim().replace(/^(?:please\s+|thabo[, ]+)+/i,'').replace(/[?!.]$/,'').trim();
 if(/^(?:generate|prepare|open|show|produce|create|download) (?:a |the )?(?:tenant )?statement for (?:my test tenant|Thabo Test Tenant)$/i.test(q))return {status:'statement'};
 let m,kind,name,amountCents;
 if((m=q.match(/^(?:create|log|raise) a test maintenance request for (?:my test tenant|Thabo Test Tenant):\s*(.+)$/i))){kind='maintenance';name=m[1];}
 else if((m=q.match(/^(?:register|add|create) a test tenant named (.+)$/i))){kind='tenant';name=m[1];}
 else if((m=q.match(new RegExp('^(?:add|register|create) a test unit named (.+?) with rent '+money+'$','i')))){kind='unit';name=m[1];amountCents=cents(m[2]);}
 else if((m=q.match(new RegExp('^(?:record|log|add) a test expense of '+money+' for (.+)$','i')))){kind='expense';name=m[2];amountCents=cents(m[1]);}
 if(kind){
  const canonical=label(name);
  if(!canonical||unsafePilotAction(name)||unsupported.test(name)||(/\b(?:and then|and record|and create|and send|and add|and register|and pay|then send)\b/i.test(name))||(amountCents!==undefined&&(!Number.isSafeInteger(amountCents)||amountCents<0||amountCents>10000000||(kind==='expense'&&amountCents===0))))return clarification;
  return {status:'prepare',action:kind,values:{label:canonical,...(amountCents===undefined?{}:{amountCents})}};
 }
 // Block unsupported variants of new write requests from falling into rent planning.
 if(canInterpretPropertyOperation(q)&&!/(?:R\s*-|R\s*0(?:\.0{1,2})?\b)/i.test(q))return {status:'plan'};
 if(/^(?:could you |can you |would you |please )?(?:(?:generate|prepare|open|produce|create|download|show) (?:a |the )?(?:tenant )?statement\b|(?:create|log|raise|register|add|record) (?:a |the |new )?(?:test )?(?:maintenance request|tenant|unit|expense)\b)/i.test(q))return clarification;
 return {status:'other'};
}

// The language model is a translator into these existing, narrow local tools,
// not an execution authority. The source request must independently support
// the test scope, action, label and explicit amount. A human reviews its
// restatement before the existing database preview and confirmation.
const testScope=/\b(?:test|pilot|demo|toets|teko|ukuhlola)\b/i;
const unsupported=/\b(?:not|never|don't|dont|without|if|unless|perhaps|maybe|or|instead|then|undo|reverse|refund|delete|remove|transfer|send|email|whatsapp|notify|approve|schedule|pay|paid to|change|adjust|cancel|waive|credit|discount|deposit|yesterday|tomorrow|next|previous|last|backdate|future|usd|eur|gbp|dollars?|euros?|pounds?|nie|moenie|ungakwazi)\b|\b\d{4}-\d{1,2}\b|[$€£]|[;\n]/i;
const actionSignals={
 statement:/\b(?:statement|staat|setatemente|isitatimende)\b/i,
 maintenance:/\b(?:maintenance|repair|ticket|work order|onderhoud|herstel|tokiso|ukulungisa)\b/i,
 tenant:/\b(?:tenant|renter|prospective|huurders?|mohiri|umqashi)\b/i,
 unit:/\b(?:unit|flat|apartment|eenheid|woonstel|yunithi|folete)\b/i,
 expense:/\b(?:expense|expenditure|cost|spent|uitgawe|uitgawes|koste|ditshenyehelo|izindleko)\b/i,
};
const writeSignal=/\b(?:add|create|record|register|log|capture|raise|prepare|enter|book|put|make|generate|produce|skep|voeg|registreer|teken|boek|ngolisa|qopha|faka|rekota|ngola|etsa)\b/i;
const normal=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const included=(source,value)=>(' '+normal(source)+' ').includes(' '+normal(value)+' ');
const testTarget=/^(?:my test tenant|our test tenant|the test tenant|Thabo Test Tenant|my pilot tenant|my demo tenant)$/i;
const explicitMoney=/(?<![\p{L}\d.,-])(?:R\s*|ZAR\s*)(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]{1,2})?(?![\d.,])/giu;
const pilotOnly='This pilot can only prepare clearly labelled synthetic test records for the designated test property or tenancy. I cannot create or change real customer records. Use the authorised workspace forms for real records. No changes made.';
const clarifyFields='Please clarify the single test task, its exact name or description, and (for a unit or expense) the exact rand amount. No changes made.';
/**
 * Resolve only a simple, single prospective-tenant instruction whose scope is
 * missing. This is a clarification, not a permission to run a tool. Do not
 * rewrite explicitly real requests, or drop contact details / property / unit
 * qualifiers / multiple tasks. The existing test parser and DB preview still
 * have to independently accept any eventual, explicitly chosen test command.
 * @param {string} question
 * @returns {{scope:'unspecified'|'real'|'test',name:string,command:string,label:string}|null}
 */
export function tenantCreationScope(question){
 const q=String(question).trim().replace(/[.!?]$/,'').trim();
 if(!q||q.length>500||unsafePilotAction(q))return null;
 const match=q.match(/^(?:(?:hi|hey|hello)\s+)?(?:thabo[, ]+)?(?:please\s+)?(?:(?:can|could|would) you\s+|i (?:need|want|would like) (?:you )?to\s+)?(?:please\s+)?(?:create|add|register)\s+(?:(?:a|an|the)\s+)?(?:new\s+)?(?:prospective\s+)?(?:(test|demo|pilot|real|actual)\s+)?(?:tenant|renter)\s+(?:(?:named|called)\s+)?(.+?)$/iu);
 if(!match)return null;
 const name=match[2].trim().replace(/^Thabo Test /i,'');
 // Preserve exact names; never interpret a target, date, financial amount,
 // second instruction or a record's additional fields as part of a name.
 if(!/^[\p{L}][\p{L} ._-]{2,99}$/u.test(name)||name.split(/\s+/).length>5||
    /\b(?:and|or|also|then|plus|with|without|for|at|in|on|to|from|of|as|under|using|please|tenant|renter|unit|flat|property|lease|rent|payment|phone|email|contact|create|add|register|record|link|move|send|delete|real|actual|test|demo|pilot)\b/iu.test(name)||
    unsafePilotAction(name)||unsupported.test(name))return null;
 const canonical=label(name);
 const command='Register a test tenant named '+name;
 const parsed=parsePropertyOperation(command);
 if(!canonical||parsed.status!=='prepare'||parsed.action!=='tenant'||parsed.values.label!==canonical)return null;
 const requested=(match[1]??'').toLowerCase();
 const scope=/^(?:real|actual)$/.test(requested)?'real':requested?'test':'unspecified';
 return {scope,name,command,label:canonical};
}

/** @param {string} question */
export function canInterpretPropertyOperation(question){
 return !unsafePilotAction(question)&&testScope.test(question)&&(writeSignal.test(question)||(actionSignals.statement.test(question)&&/\b(?:open|show|download)\b/i.test(question)))&&!unsupported.test(question)&&
 !/\b(?:and|also|plus|en)\s+(?:also\s+)?(?:add|create|record|register|log|capture|raise|generate|send|open|skep|voeg|registreer)\b/i.test(question)&&
 (['statement','maintenance','unit','expense'].some(k=>actionSignals[k].test(question))||
  (actionSignals.tenant.test(question)&&!/\b(?:rent|rental|receipt|payment|received|paid|balance|irenti|huurgeld|tefo|inkokhelo|betaling)\b/i.test(question)));
}
/** @param {string} question */
export function operationPilotBoundary(question){
 return !testScope.test(question)?pilotOnly:clarifyFields;
}
/** @param {string} raw @param {string} question
 * @returns {{status:'other'}|{status:'clarify',message:string}|{status:'suggest',command:string}} */
export function validatePropertyOperationDraft(raw,question){
 let d;
 try{if(typeof raw!=='string'||raw.length>1600)return {status:'other'};d=JSON.parse(raw);}catch{return {status:'other'};}
 if(!d||d.status!=='operation')return {status:'other'};
 const invalid=operationPilotBoundary(question);
 if(!canInterpretPropertyOperation(question)||Object.keys(d).sort().join(',')!=='action,amountCents,label,status,target'||!Object.hasOwn(actionSignals,d.action)||!actionSignals[d.action].test(question))return {status:'clarify',message:invalid};
 if(d.action!=='statement'&&/^(?:please )?(?:show|list|check|view|how much|what|which|who|tell me)\b/i.test(question))return {status:'clarify',message:invalid};
 if((d.action==='unit'||d.action==='tenant')&&/\b(?:receipt|payment|received|inkokhelo|betaling|tefo)\b/i.test(question))return {status:'clarify',message:invalid};
 // Never invent a tenant or route a real tenant request to the pilot.
 if(d.action==='statement'||d.action==='maintenance'){
  if(typeof d.target!=='string'||!testTarget.test(d.target)||!included(question,d.target))return {status:'clarify',message:pilotOnly};
 }else if(d.target!==null)return {status:'clarify',message:invalid};
 let command;
 const values=[...question.matchAll(explicitMoney)].map(m=>cents(m[0].replace(/^ZAR/i,'R')));
 if(d.action==='statement'){
  if(d.label!==null||d.amountCents!==null||values.length)return {status:'clarify',message:invalid};
  command='Generate a statement for my test tenant';
 }else{
  if(typeof d.label!=='string'||/\d/u.test(question.replace(explicitMoney,'').replace(d.label,''))||!label(d.label)||!included(question,d.label)||unsupported.test(d.label))return {status:'clarify',message:invalid};
  if(d.action==='unit'||d.action==='expense'){
   if(!Number.isSafeInteger(d.amountCents)||d.amountCents<0||d.amountCents>10000000||values.length!==1||values[0]!==d.amountCents||(d.action==='expense'&&d.amountCents===0))return {status:'clarify',message:invalid};
   const amount='R'+(d.amountCents/100).toFixed(2);
   command=d.action==='unit'?'Add a test unit named '+d.label+' with rent '+amount:'Record a test expense of '+amount+' for '+d.label;
  }else{
   if(d.amountCents!==null||values.length)return {status:'clarify',message:invalid};
   command=d.action==='tenant'?'Register a test tenant named '+d.label:'Create a test maintenance request for my test tenant: '+d.label;
  }
 }
 const parsed=parsePropertyOperation(command);
 if(parsed.status==='statement'&&d.action==='statement')return {status:'suggest',command};
 if(parsed.status!=='prepare'||parsed.action!==d.action||parsed.values.label!==label(d.label)||((parsed.values.amountCents??null)!==d.amountCents))return {status:'clarify',message:invalid};
 return {status:'suggest',command};
}
export function operationPlanningInstruction(){
 return 'For an explicit synthetic test operation ONLY, translate the user’s natural language (including South African languages) into ONE structured draft. Return {"status":"operation","action":"statement|maintenance|tenant|unit|expense","target":null,"label":null,"amountCents":null}. action must be one listed value. Statement and maintenance require target copied verbatim from the request referring to the designated test tenant, never a real person; all other targets null and use the designated test property. Statement label null; other labels must be a verbatim continuous name or description copied from the user. Unit requires explicitly stated monthly asking rent; expense requires explicitly stated exact incurred expense; set amountCents as integer ZAR cents for these only; otherwise null. New tenant is prospective, unit vacant, maintenance internal/planned, expense general category today. Never invent fields, accept conditional or multi-action requests, send, pay, modify real records, omit a specified different property/tenant, or claim completion. If uncertain return {"status":"clarify","calls":[]}. This is a draft for human review, not a tool execution.';
}
