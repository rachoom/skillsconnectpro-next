import {test} from 'node:test';
import assert from 'node:assert/strict';
import {propertyToolRegistry as registry} from '../services/propertyThaboTools.mjs';
import {verifyModelRead} from '../services/thaboModelFirst.mjs';
import {executeToolPlan} from '../services/thaboToolEngine.mjs';
import {propertyWorkflowGuidance,propertyWorkflowTarget} from '../services/propertyThaboWorkflow.mjs';
import {seed,actual,pilot} from './fixtures/thabo-day-zero-dev.mjs';

const fixture=()=>{
 const data=seed();
 data.workspace.modules.push('utilities');
 data.ledger.push({id:'d',tenancy_id:actual,kind:'deposit',amount_cents:180000,effective_on:'2026-09-01'},
  {id:'f',tenancy_id:actual,kind:'deposit_refund',amount_cents:-30000,effective_on:'2026-12-01'},
  {id:'d2',tenancy_id:pilot,kind:'deposit',amount_cents:990000,effective_on:'2026-12-01'},
  {id:'future',tenancy_id:actual,kind:'deposit',amount_cents:20000,effective_on:'2027-01-02'});
 data.quotes=[{id:'q1',request_id:'m',contractor_name:'Alpha',amount:'725.50',currency:'ZAR',status:'submitted'},
  {id:'q2',request_id:'m',contractor_name:'Beta',amount:'810.00',currency:'ZAR',status:'revision_requested'},
  {id:'q3',request_id:'n',contractor_name:'Other',amount:'5.00',currency:'ZAR',status:'approved'}];
 data.meters=[{id:'e',unit_id:'a',kind:'electricity',name:'Meter A'},{id:'w',unit_id:'a',kind:'water',name:'Water A'},{id:'e2',unit_id:'c',kind:'electricity',name:'Meter C'}];
 data.readings=[{id:'r1',meter_id:'e',reading_on:'2026-12-28',previous:'10.000',current_value:'20.125',consumption:'10.125',ledger_id:null},
  {id:'r2',meter_id:'w',reading_on:'2026-12-28',previous:10,current_value:15,consumption:5,ledger_id:'w-bill'},
  {id:'r3',meter_id:'e2',reading_on:'2026-12-28',previous:10,current_value:15,consumption:5,ledger_id:'e-bill'}];
 return data;
};
const ctx=(question,data=fixture())=>({question,data,today:'2026-12-30',now:Date.parse('2026-12-30'),pilotTenancyId:pilot});
const plan=(tool,args)=>({status:'plan',calls:[{tool,args}]});
function execute(tool,args,context){
 const p=plan(tool,args),before=structuredClone(context.data);
 const verified=verifyModelRead(p,context);
 const result='raw' in verified?executeToolPlan(verified.raw,registry,context):verified;
 assert.deepEqual(context.data,before);
 return result;
}
const depositArgs={target:'Nandi'};
const depositQuestion='What deposit is Nandi holding with us?';
const quoteArgs={request:'Leaking faucet'};
const quoteQuestion='Compare contractor quotes for the leaking faucet';
const meterArgs={kind:'electricity',property:'Jade Court'};
const meterQuestion='Show electricity readings for Jade Court';
const usageArgs={kind:'water',target:'Nandi',from:'80.125',to:'95.375'};
const usageQuestion='Calculate water usage for Nandi from 80.125 to 95.375 kL';

test('deposit: current balance isolated by tenancy and excludes rent, future deposits and other tenant',()=>{
 const r=execute('deposit_balance',depositArgs,ctx(depositQuestion));
 assert.equal(r.status,'complete');assert.match(r.answer,/1[\s\u00a0]500[.,]00/);
 assert.match(r.answer,/Nandi Sample.*Amber House/);assert.doesNotMatch(r.answer,/4[\s\u00a0]250|9[\s\u00a0]900|Demo Pilot/);
});
test('deposit: duplicate first name, dual active tenancy, missing module or unauthorised role never discloses a balance',()=>{
 for(const edit of [
  d=>d.tenants.push({id:'dup',name:'Nandi Other'}),
  d=>d.tenancies.push({...d.tenancies[1],id:'dup'}),
  d=>d.workspace.modules=d.workspace.modules.filter(m=>m!=='rent'),
  d=>d.role='viewer',
  d=>d.ledger.push({...d.ledger[2]})
 ]){
  const d=fixture();edit(d);const r=execute('deposit_balance',depositArgs,ctx(depositQuestion,d));
  assert.notEqual(r.status,'complete');assert.doesNotMatch(r.answer??r.error,/1[\s\u00a0]500/);
 }
});
test('quotes: exact request and property; amounts from recorded data, not model, no approval',()=>{
 const r=execute('quote_comparison',quoteArgs,ctx(quoteQuestion));
 assert.equal(r.status,'complete');assert.match(r.answer,/Alpha.*725[.,]50.*submitted/);assert.match(r.answer,/Beta.*810[.,]00.*revision requested/);
 assert.doesNotMatch(r.answer,/Other/);assert.match(r.answer,/Nothing has been approved/);
 const data=fixture();data.requests.push({...data.requests[0],id:'dup',site_id:'q'});
 assert.notEqual(execute('quote_comparison',quoteArgs,ctx(quoteQuestion,data)).status,'complete');
 assert.equal(execute('quote_comparison',{...quoteArgs,property:'Jade Court'},ctx(quoteQuestion+' at Jade Court',data)).status,'complete');
 data.quotes[0].currency='USD';
 assert.notEqual(execute('quote_comparison',{...quoteArgs,property:'Jade Court'},ctx(quoteQuestion+' at Jade Court',data)).status,'complete');
});
test('meter history: only exact property and utility, decimal recorded consumption and posting status',()=>{
 const r=execute('meter_history',meterArgs,ctx(meterQuestion));
 assert.equal(r.status,'complete');assert.match(r.answer,/10 → 20\.125 · recorded usage 10\.125 kWh · not posted/);
 assert.doesNotMatch(r.answer,/Water A|Meter C/);
 const d=fixture();delete d.readings;
 assert.notEqual(execute('meter_history',meterArgs,ctx(meterQuestion,d)).status,'complete');
});
test('usage: independently calculates decimals and refuses reset, wrong unit, ambiguous commas and altered model quantities',()=>{
 const r=execute('utility_usage',usageArgs,ctx(usageQuestion));
 assert.equal(r.status,'complete');assert.match(r.answer,/95\.375 − 80\.125 = 15\.25 kL/);
 assert.match(r.answer,/No meter reading, tariff or bill was recorded/);
 for(const [a,q] of [
  [{...usageArgs,from:'80'},usageQuestion],
  [usageArgs,usageQuestion.replace('kL','kWh')],
  [{...usageArgs,from:'95.375',to:'80.125'},'Calculate water usage for Nandi from 95.375 to 80.125 kL'],
  [{...usageArgs,from:'1,000'},'Calculate water usage for Nandi from 1,000 to 95.375 kL'],
  [{...usageArgs,to:95.375},usageQuestion]
 ])assert.notEqual(execute('utility_usage',a,ctx(q)).status,'complete');
});
test('new read schemas refuse added action, dates, wrong names and extra calls; legacy execution also fails closed',()=>{
 for(const [tool,args,q] of [
  ['deposit_balance',{target:'Demo'},depositQuestion],
  ['deposit_balance',depositArgs,depositQuestion+' Then refund R100'],
  ['quote_comparison',quoteArgs,quoteQuestion+' and approve Alpha'],
  ['meter_history',meterArgs,meterQuestion+' in November 2026'],
  ['meter_history',{...meterArgs,property:'Amber House'},meterQuestion],
  ['utility_usage',usageArgs,usageQuestion+' and post the bill']
 ]){
  assert.ok('error' in verifyModelRead(plan(tool,args),ctx(q)));
  assert.notEqual(executeToolPlan(JSON.stringify(plan(tool,args)),registry,ctx(q)).status,'complete');
 }
 const p=plan('deposit_balance',depositArgs);p.calls.push({tool:'occupancy',args:{}});
 assert.ok('error' in verifyModelRead(p,ctx(depositQuestion)));
 assert.ok('error' in verifyModelRead(plan('rental_account',{target:'Nandi',month:'2026-12'}),ctx(depositQuestion)));
});
test('workflow navigation uses allowlisted destinations and scopes permissions, with no inferred actions',()=>{
 const d=fixture();
 const check=(q,id)=>{const before=structuredClone(d);const r=propertyWorkflowGuidance(q,d);assert.equal(r?.id,id);assert.match(r.answer,/No changes made/);assert.deepEqual(d,before);};
 check('Transfer R100 from my test tenant’s deposit to rent','allocation');
 check('Refund R300 from Nandi’s deposit','deposit');
 check('Give Nandi a rental discount of R75','credit');
 check('Mark the leaking faucet at Jade Court as completed','maintenance_status');
 check('Mark Flat 2 vacant at Jade Court','occupancy');
 check('Enter a water meter reading of 142 kL for Flat 2','reading');
 assert.equal(propertyWorkflowGuidance('Do not refund the deposit',d),null);
 assert.equal(propertyWorkflowGuidance('Refund the deposit; create unit',d),null);
 assert.equal(propertyWorkflowGuidance('Mark the invoice as completed',d),null);
 assert.equal(propertyWorkflowTarget('constructor','abc'),null);
 assert.equal(propertyWorkflowTarget('https://wrong.invalid','abc'),null);
 assert.equal(propertyWorkflowTarget('quotations','a&tab=admin').href,'/business/workspace?org=a%26tab%3Dadmin&tab=quotes&focus=records');
 d.role='viewer';assert.equal(propertyWorkflowGuidance('Refund R300 from Nandi’s deposit',d),null);
 d.role='finance';assert.equal(propertyWorkflowGuidance('Mark Flat 2 vacant at Jade Court',d),null);
 d.workspace.modules=['property'];assert.equal(propertyWorkflowGuidance('Refund R300 from Nandi’s deposit',d),null);
});
