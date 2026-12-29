// Shared phase-1 engine: untrusted model output is a bounded read-only plan, never code.
import {reportLanguage} from './propertyReportPolicy.mjs';
export const THABO_ENGINE_VERSION=1;
export const MAX_THABO_CALLS=4;
const plainObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const onlyKeys=(o,keys)=>plainObject(o)&&Object.keys(o).every(k=>keys.includes(k));
const failure=(status,answer)=>({status,answer,tools:[]});
export function validateToolPlan(raw,registry){
 if(typeof raw!=='string'||raw.length>6000)throw Error('Invalid plan length');
 const plan=JSON.parse(raw);
 if(!onlyKeys(plan,['status','calls'])||!['plan','clarify','unsupported'].includes(plan.status)||!Array.isArray(plan.calls))throw Error('Invalid plan');
 if(plan.status!=='plan'){
  if(plan.calls.length)throw Error('Unexpected tool calls');
  return {status:plan.status,calls:[]};
 }
 if(!plan.calls.length||plan.calls.length>MAX_THABO_CALLS)throw Error('Invalid number of calls');
 const seen=new Set();
 const calls=plan.calls.map(call=>{
  if(!onlyKeys(call,['tool','args'])||typeof call.tool!=='string'||!plainObject(call.args)||!Object.hasOwn(registry,call.tool))throw Error('Unknown tool or arguments');
  const tool=registry[call.tool];
  if(tool.mode!=='read')throw Error('Writes forbidden');
  const args=tool.validate(call.args);
  const key=call.tool+':'+JSON.stringify(args);
  if(seen.has(key))throw Error('Duplicate tool call');
  seen.add(key);
  return {tool:call.tool,args};
 });
 return {status:'plan',calls};
}
/** All calls are validated and authorised before any executes. No model text is returned to the user. */
export function executeToolPlan(raw,registry,context){
 let plan;
 try{plan=validateToolPlan(raw,registry);}catch{return failure('invalid','I could not verify a safe plan for that request. Please rephrase or ask one specific question. No changes made.');}
 if(plan.status==='clarify')return failure('clarify','I need more detail. Please specify the property or tenant, the reporting period and the information you want. No changes made.');
 if(plan.status==='unsupported')return failure('unsupported','I cannot safely perform that request with my available tools. Use the relevant workspace form for changes or ask about recorded rent, occupancy, leases, arrears, expenses or maintenance. No changes made.');
 if(plan.calls.some(c=>!registry[c.tool].allowed(context)))return failure('denied','One or more requested reports are not available under your workspace permissions or enabled modules. No changes made.');
 if(context.verify&&!context.verify(plan.calls,context))return failure('clarify','I could not match every report, name or date to your request. Ask for one property or tenant at a time and specify the month or number of days. Vacancy, arrears and maintenance reports show current records only. No changes made.');
 const results=[];
 for(const call of plan.calls){
  try{
   const r=registry[call.tool].run(context,call.args);
   if(!r||typeof r.text!=='string'||!r.text.trim()||r.text.length>18000||!['ok','clarify','unavailable'].includes(r.status))throw Error('Unverified result');
   results.push({tool:call.tool,status:r.status,text:r.text});
  }catch{results.push({tool:call.tool,status:'unavailable',text:'I could not verify the complete records for this report. Please review the workspace records.'});}
 }
 const complete=results.every(r=>r.status==='ok');
 const language=context.language??reportLanguage(context.question);
 const footer=results.every(r=>r.tool==='rental_account')?(language==='af'?'Leesalleen-resultate uit die gemagtigde werkruimte. Geen veranderinge aangebring nie.':language==='st'?'Liphetho tsa ho bala feela tse tsoang sebakeng sa mosebetsi se lumelletsoeng. Ha ho letho le fetotsoeng.':language==='zu'?'Imiphumela yokufunda kuphela. Akukho okushintshiwe.':null):null;
 return {status:complete?'complete':'partial',tools:results.map(({tool,status})=>({tool,status})),answer:results.map(r=>r.text).join('\n\n')+'\n\n'+(footer??'Read-only results from the authorised workspace. No changes made.')};
}
