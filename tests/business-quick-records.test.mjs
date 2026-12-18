import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {businessFinancialSummary,businessRequestFinance} from '../services/businessFinance.mjs';
import {businessWorkspaceHref,businessFilter,businessScrollTarget} from '../services/businessNavigation.mjs';
test('outstanding invoices count only invoices less payments per request, irrespective of work status',()=>{
 const records=[
 {id:'approved',approved_cost:200,invoice_cost:null,recorded_payment:null,due_at:'2000-01-01'},
 {id:'partial',invoice_cost:300.25,recorded_payment:100.1,status:'completed'},
 {id:'unpaid',invoice_cost:100,recorded_payment:null},
 {id:'paid',invoice_cost:20,recorded_payment:20},
 {id:'overpaid',invoice_cost:10,recorded_payment:30},
 {id:'unlinked-payment',invoice_cost:null,recorded_payment:5},
 ];
 const summary=businessFinancialSummary(records);
 assert.deepEqual(summary.outstandingRequests.map(r=>r.id),['partial','unpaid']);
 assert.deepEqual(summary.paidRequests.map(r=>r.id),['partial','paid','overpaid','unlinked-payment']);
 assert.equal(summary.outstandingCents,30015);
 assert.equal(summary.recordedCents,15510);
 assert.deepEqual(businessRequestFinance(records[0]),{invoiced:0,paid:0,outstanding:0});
 assert.equal(businessFinancialSummary([]).outstandingCents,0);
});
test('each quick view lands in the selected filtered records',()=>{
 for(const [tab,filter] of [['requests','urgent'],['requests','overdue'],['quotes','pending'],['reports','paid'],['reports','outstanding']]){
  assert.equal(businessFilter(tab,filter),filter);
  assert.equal(businessWorkspaceHref({org:'org',tab,focus:'records',filter}),`/business/workspace?org=org&tab=${tab}&focus=records&filter=${filter}`);
  assert.equal(businessScrollTarget({tab,filter,focus:'records',edit:true}),`business-records-${tab}`);
 }
 const w=readFileSync(new URL('../app/business/workspace/workspace.tsx',import.meta.url),'utf8');
 for(const [tab,filter] of [['requests','urgent'],['requests','overdue'],['quotes','pending'],['reports','paid'],['reports','outstanding']])assert.ok(w.includes(`switchTab('${tab}','records','${filter}')`));
 assert.match(w,/items=\{quickTiles\}/);
 assert.match(w,/#request-costs/);
 assert.match(w,/not classified as overdue/);
});
