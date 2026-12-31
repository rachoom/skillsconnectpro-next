import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extendedInstruction,extendedReadAnswer} from '../services/propertyThaboExtended.mjs';
import {pendingWorkflowChoice,resolvePendingWorkflowChoice} from '../services/thaboPendingChoice.mjs';
const today='2026-12-30';
const d={role:'owner',workspace:{modules:['property','rent','utilities']},sites:[{id:'site',name:'Jade Court'}],units:[{id:'unit',site_id:'site',name:'Flat 3'}],tenants:[{id:'n',name:'Nandi Sample'}],tenancies:[{id:'lease',tenant_id:'n',unit_id:'unit',starts_on:'2026-01-01'}],contractors:[{id:'a',display_name:'Alpha Electric',trade:'Electrician'},{id:'b',display_name:'Beta Paint',trade:'Painter'}],requests:[{id:'job',title:'Broken latch',site_id:'site',status:'request_received',assigned_contractor_id:'a'}],bookings:[{id:'booking',request_id:'job',contractor_id:'a',status:'confirmed',starts_at:'2027-01-04T22:00:00Z'}]};
const cases=[
 ['List vacancies for November 2026','historical_vacancy',{p_month:'2026-11-01'},'read'],
 ['Find me three available electricians for Jade Court on 2027-01-05','available_contractors',{p_site:'site',p_trade:'electrician',p_day:'2027-01-05',p_count:3},'read'],
 ['Record prior WhatsApp consent for contractor Alpha Electric','ext_consent',{contractorId:'a',allowed:true}],
 ['Record contractor Alpha Electric confirmed available at Jade Court on 2027-01-05','ext_availability',{contractorId:'a',siteId:'site',day:'2027-01-05',allowed:true}],
 ['Ask the current contractor to quote on the broken latch at Jade Court','ext_quote_request',{requestId:'job',contractorIds:['a']}],
 ['Invite contractors Alpha Electric and Beta Paint to quote on Broken latch at Jade Court','ext_invite',{requestId:'job',contractorIds:['a','b']}],
 ['Book contractor Alpha Electric for Broken latch at Jade Court on 2027-01-05','ext_booking',{requestId:'job',contractorIds:['a'],day:'2027-01-05'}],
 ['Cancel the booking for Broken latch with Alpha Electric at Jade Court on 2027-01-05 and notify by WhatsApp','ext_cancellation',{requestId:'job',bookingId:'booking'}],
 ['Email rental statement for Nandi Sample for December 2026','ext_statement',{tenancyId:'lease',month:'2026-12'}],
 ['Set the agreed water tariff at Jade Court to R37.45 per kL effective 2026-12-30','ext_tariff',{siteId:'site',kind:'water',rateCents:3745,day:'2026-12-30'}],
 ['Allocate R75.50 from key deposit reference KEY1 to invoice reference INV1 for Flat 3 at Jade Court','ext_invoice_offset',{tenancyId:'lease',depositRef:'KEY1',invoiceRef:'INV1',amountCents:7550}]
];
for(const [q,action,values,status='prepare'] of cases)test('grounded extended instruction: '+action,()=>{
 const result=extendedInstruction(q,d,today);
 assert.deepEqual(result,{status,action,[status==='read'?'args':'values']:values});
});
test('complete input, no negations, duplicates, unknown property, extra actions or arbitrary email',()=>{
 for(const q of [
 'Do not record prior WhatsApp consent for contractor Alpha Electric',
 'Book contractor Alpha Electric for Broken latch at Jade Court on 2027-01-05 and send an email',
 'Email rental statement for Nandi Sample for December 2026 to anyone@example.invalid',
 'Invite contractors Alpha Electric and Alpha Electric to quote on Broken latch at Jade Court',
 'Set the agreed water tariff at Jade Court to R37.45 per kWh effective 2026-12-30',
 'Record contractor Alpha Electric confirmed available at Jade Court on 2027-02-30',
 'Allocate R75.50 from key deposit reference KEY1 to invoice reference INV1 for Flat 3 at Unknown',
 ])assert.notEqual(extendedInstruction(q,d,today).status,'prepare',q);
});
test('original incomplete requests recover with explicit missing details',()=>{
 for(const q of ['Find me three available electricians for Jade Court','Book an electrician for 5 January 2027 at Jade Court','WhatsApp the contractor that the work is cancelled','Send Nandi her rental statement by email','Apply R37.45 per kL to all tenants’ water invoices','Apply the key deposit against the last invoice for Flat 3.','Please invite two painters to price the vacancy at Jade Court.'])assert.equal(extendedInstruction(q,d,today).status,'clarify',q);
});
test('historical data gaps and contractor availability are not invented',()=>{
 assert.equal(extendedReadAnswer('historical_vacancy',{status:'coverage_missing'}).status,'clarify');
 assert.match(extendedReadAnswer('historical_vacancy',{status:'ok',rows:[{site_name:'Jade Court',unit_name:'Flat 3'}]}).answer,/Jade Court \/ Flat 3/);
 assert.match(extendedReadAnswer('available_contractors',{status:'ok',rows:[],date:'2027-01-05'}).answer,/0 contractor/);
});
test('scoped date and month follow-up produces editable exact command; no guessing or automatic confirmation',()=>{
 const time=Date.parse(today),org='org';
 for(const [question,answer,full] of [['Find me three available electricians for Jade Court','2027-01-05','find three available electricians for Jade Court on 2027-01-05'],['Send Nandi her rental statement by email','2026-12','email rental statement for Nandi Sample for December 2026']]){
  const pending=pendingWorkflowChoice(extendedInstruction(question,d,today),org,time);
  assert.equal(resolvePendingWorkflowChoice(pending,org,answer,time+1000),full);
  assert.equal(resolvePendingWorkflowChoice(pending,'other',answer,time+1000),null);
  assert.equal(resolvePendingWorkflowChoice(pending,org,answer,time+300001),null);
  assert.equal(resolvePendingWorkflowChoice(pending,org,'yes',time+1000),null);
 }
});
