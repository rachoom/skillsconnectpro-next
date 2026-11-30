import test from 'node:test';
import assert from 'node:assert/strict';
import { createCustomerOutcomes } from '../services/marketplace/customerOutcomes.mjs';
test('three submitted requests with no dispatch match observed staging baseline', () => {
 const report = createCustomerOutcomes(['a','b','c'].map(id=>({id,status:'assessment_complete'})));
 assert.deepEqual(report.result(), {submitted:3,invited:0,sent:0,delivered:0,viewed:0,responded:0,selected:0,released:0,reported:0,completed:0,cancelled:0,failedProjects:0,invitations:0,failedInvitations:0,awaitingAttribution:true});
});
test('counts distinct projects across invitation waves and separates failures and closure', () => {
 const report=createCustomerOutcomes([{id:'a',status:'completed'},{id:'b',status:'cancelled'},{id:'c',status:'matching'}]);
 const ts='2026-11-30T12:00:00Z';
 report.add([{project_id:'a',status:'accepted',sent_at:ts,delivered_at:ts,viewed_at:ts},{project_id:'a',status:'failed'},{project_id:'b',status:'sent',sent_at:ts},{project_id:'outside',status:'failed'}],[{project_id:'a'},{project_id:'a'}],[{project_id:'a',selected_at:ts,contact_released_at:ts,completion_reported_at:ts}]);
 report.add([{project_id:'c',status:'queued'}],[],[]);
 assert.deepEqual(report.result(), {submitted:3,invited:3,sent:2,delivered:1,viewed:1,responded:1,selected:1,released:1,reported:1,completed:1,cancelled:1,failedProjects:1,invitations:4,failedInvitations:1,awaitingAttribution:true});
});
test('empty cohort ignores unrelated records',()=>{const r=createCustomerOutcomes([]);r.add([{project_id:'x',status:'failed'}],[{project_id:'x'}],[{project_id:'x',selected_at:'yes'}]);assert.equal(r.result().submitted,0);assert.equal(r.result().invitations,0);assert.equal(r.result().responded,0);assert.equal(r.result().selected,0);});
