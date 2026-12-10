import test from 'node:test';
import assert from 'node:assert/strict';
import { providerPerformance, formatResponseTime } from '../services/marketplace/providerPerformance.js';
const now=Date.parse('2026-12-10T12:00:00Z'), since='2026-09-11T12:00:00Z';
const base={created_at:'2026-12-09T10:00:00Z', delivered_at:'2026-12-09T10:02:00Z', response_deadline:'2026-12-09T12:00:00Z',status:'delivered'};
const get=(i=[],r=[],m=[])=>providerPerformance(i,r,m,{now,since});
test('new provider has no invented rate or response time',()=>{const x=get();assert.equal(x.responseRate,null);assert.equal(x.averageMinutes,null);assert.equal(x.received,0);});
test('only confirmed deliveries and replies count, pending and cancellations do not penalise',()=>{
  const x=get([{...base,id:'a'},{...base,id:'b',status:'failed',delivered_at:null},{...base,id:'c',status:'cancelled'},{...base,id:'d',response_deadline:'2026-12-11T00:00:00Z'},{...base,id:'e',status:'sent',delivered_at:null},{...base,id:'f',status:'declined',delivered_at:null}],[{lead_invitation_id:'f',created_at:'2026-12-09T10:30:00Z'}]);
  assert.equal(x.received,4);assert.equal(x.answered,1);assert.equal(x.overdue,1);assert.equal(x.pending,1);assert.equal(x.responseRate,50);assert.equal(x.averageMinutes,null);
});
test('deduplicates replies and jobs, measures response time and period boundaries',()=>{
  const x=get([{...base,id:'a'},{...base,id:'a'},{...base,id:'old',created_at:'2026-01-01T00:00:00Z'}],[{lead_invitation_id:'a',created_at:'2026-12-09T10:12:00Z'},{lead_invitation_id:'a',created_at:'2026-12-09T10:22:00Z'}],[{project_id:'p',status:'completed',selected_at:'2026-12-01T00:00:00Z',completion_reported_at:'2026-12-09T00:00:00Z'},{project_id:'p',status:'completed',selected_at:'2026-12-01T00:00:00Z',completion_reported_at:'2026-12-09T00:00:00Z'}]);
  assert.equal(x.received,1);assert.equal(x.answered,1);assert.equal(x.averageMinutes,10);assert.equal(x.selected,1);assert.equal(x.completed,1);assert.equal(formatResponseTime(65),'1h 5m');
});
