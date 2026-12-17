import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';import test from 'node:test';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('three booking paths have explicit, different notification rules',()=>{
 const api=read('app/api/business/bookings/route.ts');
 assert.match(api,/mode==='diary'/);assert.match(api,/mode==='confirmed'/);assert.match(api,/mode==='request'/);
 assert.match(api,/managerConfirmed!==true/);assert.match(api,/confirmSend!==true/);
 assert.match(api,/manual_required/);assert.match(api,/BUSINESS_BOOKING_WHATSAPP_ENABLED/);
});
test('contractor booking reply is one-time and revokes the response token',()=>{
 const api=read('app/api/business/bookings/respond/route.ts');
 assert.match(api,/enforcePublicRequestLimit/);
 assert.match(api,/response_token_hash:null/);assert.match(api,/\.eq\('status','pending'\)/);assert.match(api,/token_expires_at/);
});
test('database bookings enforce team-scoped reads and disallow direct writes',()=>{
 const sql=read('supabase/migrations/20261217180000_business_contractors_bookings.sql');
 assert.match(sql,/enable row level security/);assert.match(sql,/revoke all on public\.business_bookings/);assert.match(sql,/business_role\(organisation_id\)/);
});
test('booking section is visible in the maintenance request and replaces fake scheduling',()=>{
 const page=read('app/business/workspace/requests/[id]/page.tsx');
 assert.match(page,/<BookingPanel/);assert.match(page,/id:'bookings'/);
 const actions=read('app/business/workspace/requests/[id]/request-actions.tsx');
 assert.doesNotMatch(actions,/\['scheduled','Scheduled'\]/);
 const panel=read('app/business/workspace/requests/[id]/booking-panel.tsx');
 for(const name of ['Save to Diary','Send Booking Request','Already Confirmed'])assert.match(panel,new RegExp(name));
});

test('manual request can be opened again without keeping a live token in the database',()=>{const r=read('app/api/business/bookings/route.ts');assert.match(r,/action==='resend_manual'/);assert.match(r,/response_token_hash:hash/);assert.match(read('app/business/workspace/requests/[id]/booking-panel.tsx'),/Send via WhatsApp/);});
