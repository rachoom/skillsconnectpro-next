import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {businessActivityDestination as dest} from '../services/businessActivityNavigation.mjs';
const org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',requestId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const base='/business/workspace/requests/'+requestId+'?org='+org;
const route=(event_type,detail='',options={})=>dest({event_type,detail},{organisationId:org,requestId,...options});
test('each live activity type opens the real function for the same request',()=>{
 for(const event of ['booking_created','booking_sent','booking_cancelled','booking_confirmed','marketplace_booking_requested','contractor_booking_reply']){
  assert.equal(route(event).href,base+'#request-bookings',event);
 }
 for(const event of ['quote_recorded','quote_approved','quote_rejected','quote_revision_requested'])assert.equal(route(event).href,base+'#request-quotes',event);
 assert.equal(route('created','Maintenance request received').href,base+'#request-brief');
 assert.equal(route('invoice_recorded').href,base+'#request-costs');
 assert.equal(route('payment_recorded').href,base+'#request-costs');
 assert.equal(route('status_changed','in_progress → completed',{canManage:true}).href,base+'#request-progress');
 assert.equal(route('status_changed','in_progress → completed',{canManage:false}).href,base+'#request-brief');
});
test('historic contractor assignment resolves by recorded name without mis-linking current assignment',()=>{
 const contractors=[{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',display_name:'Raymond'},{id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',display_name:'Different Contractor'}];
 assert.equal(route('contractor_assigned','Assigned contractor: Raymond',{contractors}).href,'/business/workspace/contractors/'+contractors[0].id+'?org='+org);
 const missing=route('contractor_assigned','Assigned contractor: Former Contractor',{contractors});
 assert.equal(missing.href,'/business/workspace?org='+org+'&tab=contractors&focus=records');
 assert.equal(route('contractor_assigned','Assigned contractor: Raymond',{contractors:[contractors[0],{...contractors[0],id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'}]}).href,missing.href);
});
test('unknown historical events open the authorised maintenance record, not a made-up function',()=>{
 assert.equal(route('legacy_imported','Record migrated').href,base+'#request-brief');
 assert.match(route('marketplace_booking_requested','SCP provider availability request submitted to WhatsApp').actionLabel,/bookings/);
});
test('all activity cards have explicit click destinations and existing page anchors',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const page=read('app/business/workspace/requests/[id]/page.tsx'),panel=read('app/business/workspace/requests/[id]/booking-panel.tsx'),actions=read('app/business/workspace/requests/[id]/request-actions.tsx');
 const tile=read('app/business/workspace/business-record-tile.tsx');
 assert.match(page,/businessActivityDestination\(event/);
 assert.match(page,/href=\{target\.href\}/);
 assert.match(page,/actionLabel=\{target\.actionLabel\}/);
 for(const id of ['request-brief','request-quotes','request-costs','request-history'])assert.ok(page.includes('id="'+id+'"'),id);
 assert.match(panel,/id="request-bookings"/);
 assert.match(actions,/id="request-progress"/);
 assert.match(tile,/actionLabel&&/);
});

test('quotation cards open the quotation workspace while keeping approval controls interactive',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const page=read('app/business/workspace/requests/[id]/page.tsx');
 const tile=read('app/business/workspace/business-record-tile.tsx');
 assert.match(page,/actionLabel="Open Quotations workspace"/);
 assert.match(page,/tab=quotes&focus=records/);
 assert.match(page,/quote\.status==='submitted'/);
 assert.match(tile,/if\(href&&children\)/);
 assert.match(tile,/recordInsideLink/);
 assert.match(tile,/<div className=\{styles\.recordActions\}>\{children\}<\/div>/);
});
