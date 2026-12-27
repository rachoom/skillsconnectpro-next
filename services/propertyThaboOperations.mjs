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
 * @returns {{status:'statement'}|{status:'clarify',message:string}|{status:'prepare',action:string,values:{label:string,amountCents?:number}}|{status:'other'}}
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
  if(!canonical||(/\b(?:and then|and record|and create|and send|and add|and register|and pay|then send)\b/i.test(name))||(amountCents!==undefined&&(!Number.isSafeInteger(amountCents)||amountCents<0||amountCents>10000000||(kind==='expense'&&amountCents===0))))return clarification;
  return {status:'prepare',action:kind,values:{label:canonical,...(amountCents===undefined?{}:{amountCents})}};
 }
 // Block unsupported variants of new write requests from falling into rent planning.
 if(/^(?:could you |can you |would you |please )?(?:(?:generate|prepare|open|produce|create|download|show) (?:a |the )?(?:tenant )?statement\b|(?:create|log|raise|register|add|record) (?:a |the |new )?(?:test )?(?:maintenance request|tenant|unit|expense)\b)/i.test(q))return clarification;
 return {status:'other'};
}
