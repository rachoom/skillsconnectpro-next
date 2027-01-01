import test from 'node:test';
import {periods} from '../services/propertyReportPolicy.mjs';
import assert from 'node:assert/strict';
import {bridgePropertyWorkflow} from '../services/propertyThaboIntentBridge.mjs';
import {parseModelFirst,resolveModelTenancy} from '../services/thaboModelFirst.mjs';
import {managedInstruction} from '../services/propertyThaboManaged.mjs';
import {financialInstruction} from '../services/propertyThaboFinancial.mjs';
import {extendedInstruction} from '../services/propertyThaboExtended.mjs';
import {expansionMatches} from '../services/propertyThaboReadExpansion.mjs';

const today='2026-12-31';
const data={
 role:'owner',workspace:{modules:['property','expenses','rent','utilities']},
 sites:[{id:'s',name:'Marula Park'}],
 tenants:[{id:'t',name:'Naledi Mokoena'}],
 units:[{id:'u',name:'Flat 11',site_id:'s'}],
 tenancies:[{id:'lease',tenant_id:'t',unit_id:'u',starts_on:'2026-04-01'}],
 requests:[{id:'job',title:'Gate light',site_id:'s',assigned_contractor_id:'c',status:'open'}],
 contractors:[{id:'c',display_name:'Sun Wire',trade:'Electrician'}],
 bookings:[],quotes:[]
};
const workflow=(action,parts={})=>({
 status:'workflow',language:'en',action,target:null,property:null,
 request:null,contractor:null,amountCents:null,description:null,day:null,...parts
});
const messages={
 expense:[
  ['I paid R318.70 today for sealant at Marula Park. Please log the expense.','sealant'],
  ['Ek het vandag R318,70 vir seëlmiddel by Marula Park betaal. Teken die uitgawe aan.','seëlmiddel'],
  ['Ngikhokhe u-R318.70 namuhla ngithenga i-sealant eMarula Park. Ngicela ubhale lezi zindleko.','sealant'],
  ['Ke lefile R318.70 kajeno bakeng sa sealant Marula Park. Ngola ditshenyehelo tsena.','sealant']
 ],
 deposit:[
  'We received R612.34 as a security deposit from Naledi Mokoena today. Capture it.',
  'Ons het vandag R612,34 as deposito van Naledi Mokoena ontvang. Teken dit aan.',
  'Sithole idiphozithi engu-R612.34 kuNaledi Mokoena namuhla. Ngicela uyiqophe.',
  'Re fumane dipositi ya R612.34 ho Naledi Mokoena kajeno. E ngole.'
 ],
 booking:[
  'Please ask Sun Wire to come to Marula Park on 8 January 2027 for the Gate light repair.',
  'Vra Sun Wire om op 8 Januarie 2027 na Marula Park te kom vir die Gate light herstelwerk.',
  'Cela uSun Wire aze eMarula Park ngo-8 Januwari 2027 ezolungisa i-Gate light.',
  'Kopa Sun Wire ho tla Marula Park ka la 8 Pherekgong 2027 ho lokisa Gate light.'
 ],
 balance:[
  'Could you check how much of Naledi Mokoena’s deposit we still hold?',
  'Hoeveel van Naledi Mokoena se deposito hou ons nog?',
  'Singakanani isibambiso sikaNaledi Mokoena esisasiphethe?',
  'Re sa tshwere bokae ba dipositi ya Naledi Mokoena?'
 ]
};
for(const [i,[question,description]] of messages.expense.entries())test('grounded incurred expense in language '+i,()=>{
 const raw=workflow('managed_expense',{language:['en','af','zu','st'][i],property:'Marula Park',description,amountCents:31870,day:today});
 const plan=parseModelFirst(JSON.stringify(raw),question);
 assert.ok(plan);
 const bridged=bridgePropertyWorkflow(plan,question,data,today);
 assert.equal(bridged.status,'ready',bridged.answer);
 assert.deepEqual(managedInstruction(bridged.command,data,today),
 {status:'prepare',action:'managed_expense',values:{siteId:'s',amountCents:31870,description}});
});
for(const [i,question] of messages.deposit.entries())test('grounded received security deposit in language '+i,()=>{
 const raw=workflow('deposit_receipt',{language:['en','af','zu','st'][i],target:'Naledi Mokoena',amountCents:61234,day:today});
 const bridged=bridgePropertyWorkflow(parseModelFirst(JSON.stringify(raw),question),question,data,today);
 assert.equal(bridged.status,'ready',bridged.answer);
 assert.deepEqual(financialInstruction(bridged.command,data,today,'lease'),
 {status:'prepare',action:'deposit_receipt',tenancyId:'lease',amountCents:61234,reason:null});
});
for(const [i,question] of messages.booking.entries())test('grounded contractor booking in language '+i,()=>{
 const raw=workflow('ext_booking',{language:['en','af','zu','st'][i],property:'Marula Park',request:'Gate light',contractor:'Sun Wire',day:'2027-01-08'});
 const bridged=bridgePropertyWorkflow(parseModelFirst(JSON.stringify(raw),question),question,data,today);
 assert.equal(bridged.status,'ready',bridged.answer);
 assert.deepEqual(extendedInstruction(bridged.command,data,today),
 {status:'prepare',action:'ext_booking',values:{requestId:'job',contractorIds:['c'],day:'2027-01-08'}});
});
for(const [i,question] of messages.balance.entries())test('natural read matches deposit report in language '+i,()=>{
 assert.equal(expansionMatches('deposit_balance',{target:'Naledi Mokoena'},question),true);
});
test('source cannot lose a second amount',()=>{
 const q='Record a real expense of R100 for parts and R55 for paint at Marula Park';
 const x=workflow('managed_expense',{property:'Marula Park',description:'parts',amountCents:10000,day:today});
 assert.equal(bridgePropertyWorkflow(x,q,data,today).status,'clarify');
 assert.equal(managedInstruction(q,data,today).status,'clarify');
});
test('source cannot lose a conditional approval',()=>{
 const q='Record a real expense of R520 for paint if the owner approves at Marula Park';
 const x=workflow('managed_expense',{property:'Marula Park',description:'paint',amountCents:52000,day:today});
 assert.equal(bridgePropertyWorkflow(x,q,data,today).status,'clarify');
 assert.equal(managedInstruction(q,data,today).status,'clarify');
});
test('source cannot silently backdate or rewrite an expense date',()=>{
 const q='Record a real expense of R480 for plumbing yesterday at Marula Park';
 const x=workflow('managed_expense',{property:'Marula Park',description:'plumbing',amountCents:48000,day:today});
 assert.equal(bridgePropertyWorkflow(x,q,data,today).status,'clarify');
 assert.equal(managedInstruction(q,data,today).status,'clarify');
});
test('hallucinated source name and price are rejected',()=>{
 const q=messages.expense[0][0];
 assert.equal(bridgePropertyWorkflow(workflow('managed_expense',{property:'Other Property',description:'sealant',amountCents:31870,day:today}),q,data,today).status,'clarify');
 assert.equal(bridgePropertyWorkflow(workflow('managed_expense',{property:'Marula Park',description:'sealant',amountCents:31871,day:today}),q,data,today).status,'clarify');
 assert.equal(bridgePropertyWorkflow(workflow('managed_expense',{property:'Marula Park',description:'sealant',amountCents:31870,day:'2026-12-30'}),q,data,today).status,'clarify');
});
test('unsupported tool, injected keys and missing visit date are rejected',()=>{
 const q=messages.booking[0];
 assert.equal(bridgePropertyWorkflow(workflow('ext_send_sms',{property:'Marula Park'}),q,data,today).status,'clarify');
 assert.equal(bridgePropertyWorkflow({...workflow('ext_booking',{property:'Marula Park',request:'Gate light',contractor:'Sun Wire',day:'2027-01-08'}),organisationId:'other'},q,data,today).status,'clarify');
 assert.equal(bridgePropertyWorkflow(workflow('ext_booking',{property:'Marula Park',request:'Gate light',contractor:'Sun Wire',day:'2027-01-09'}),q,data,today).status,'clarify');
});
test('a deposit is not silently reclassified as rent',()=>{
 const q='Record a rent payment of R612.34 for Naledi Mokoena';
 const x=workflow('deposit_receipt',{target:'Naledi Mokoena',amountCents:61234,day:today});
 assert.equal(bridgePropertyWorkflow(x,q,data,today).status,'clarify');
});
test('extra deposit report instructions do not vanish',()=>{
 assert.equal(expansionMatches('deposit_balance',{target:'Naledi Mokoena'},'How much of Naledi Mokoena’s deposit should we refund next week?'),false);
});

test('source dates recognise named December in isiZulu and Sesotho without changing other months',()=>{
 assert.deepEqual(periods('unaledi usakweleta malini ngerenti kadisemba 2026','2026-12-31'),['2026-12']);
 assert.deepEqual(periods('naledi o ntse a kolota bokae ka rente ya tshitwe 2026','2026-12-31'),['2026-12']);
 assert.deepEqual(periods('rent for november 2026','2026-12-31'),['2026-11']);
});

test('isiZulu subject prefix is grounded without changing or guessing tenant identity',()=>{
 const q='UNaledi Mokoena usakweleta malini ngerenti kaDisemba 2026?';
 const plan={status:'plan',language:'zu',calls:[{tool:'rental_account',args:{target:'UNaledi Mokoena',month:'2026-12'}}]};
 assert.ok(parseModelFirst(JSON.stringify(plan),q));
 const resolved=resolveModelTenancy({target:'UNaledi Mokoena'},q,data,today,'test-lease',{month:'2026-12'});
 assert.equal(resolved.id,'lease',resolved.error);
 const other={...data,tenants:[...data.tenants,{id:'t2',name:'Naledi Mokoena'}]};
 assert.ok(resolveModelTenancy({target:'UNaledi Mokoena'},q,other,today,'test-lease',{month:'2026-12'}).error);
});
test('ordinary repair suffix maps to one exact recorded job title',()=>{
 const q='Please ask Sun Wire to come to Marula Park on 8 January 2027 for the Gate light repair.';
 const x=workflow('ext_booking',{property:'Marula Park',request:'Gate light repair',contractor:'Sun Wire',day:'2027-01-08'});
 const result=bridgePropertyWorkflow(x,q,data,today);
 assert.equal(result.status,'ready',result.answer);
 assert.deepEqual(extendedInstruction(result.command,data,today),{status:'prepare',action:'ext_booking',values:{requestId:'job',contractorIds:['c'],day:'2027-01-08'}});
});
test('different job titles and multiple matching jobs are never guessed',()=>{
 const q='Please ask Sun Wire to come to Marula Park on 8 January 2027 for the Gate light repair.';
 const x=workflow('ext_booking',{property:'Marula Park',request:'Gate light repair',contractor:'Sun Wire',day:'2027-01-08'});
 assert.equal(bridgePropertyWorkflow(x,q,{...data,requests:[...data.requests,{id:'second',title:'Gate light',site_id:'s'}]},today).status,'clarify');
});
