import test from 'node:test';
import assert from 'node:assert/strict';
import {providerEngagement} from '../services/marketplace/providerEngagement.js';
const now=Date.parse('2026-12-11T12:00:00Z'),since='2026-09-12T12:00:00Z';
const p=[1,2,3,4].map(id=>({id,name:'Provider '+id}));
const base={created_at:'2026-12-10T10:00:00Z',response_deadline:'2026-12-10T12:00:00Z'};
test('delivery failures do not create missed replies; new providers have no rate',()=>{const r=providerEngagement(p,[{...base,id:'a',provider_id:1,status:'failed'}],[],[],{since,now});assert.equal(r.counts.delivery_issue,1);assert.equal(r.counts.follow_up,0);assert.equal(r.counts.not_reached,4);assert.equal(r.rows[0].responseRate,null);});
test('confirmed overdue and answered invitations are separate from cancelled and pending',()=>{const r=providerEngagement(p,[{...base,id:'a',provider_id:1,status:'delivered'},{...base,id:'b',provider_id:2,status:'accepted'},{...base,id:'c',provider_id:3,status:'cancelled',delivered_at:base.created_at},{...base,id:'d',provider_id:4,status:'delivered',response_deadline:'2026-12-12T12:00:00Z'}],[],[],{since,now});assert.equal(r.counts.reached,4);assert.equal(r.counts.follow_up,1);assert.equal(r.counts.responsive,1);assert.equal(r.counts.awaiting_reply,1);});
test('expired availability returns to unconfirmed, pauses stay separate',()=>{const r=providerEngagement(p,[],[],[{provider_id:1,availability_status:'available_today',available_until:'2026-12-12T00:00:00Z'},{provider_id:2,availability_status:'unavailable',available_until:null},{provider_id:3,availability_status:'available_now',available_until:'2026-12-11T11:00:00Z'}],{since,now});assert.equal(r.counts.available,1);assert.equal(r.counts.paused,1);assert.equal(r.counts.unconfirmed,2);});
