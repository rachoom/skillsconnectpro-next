import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {businessToday,businessBookingDateWindow,isDateOnlyBooking,formatBusinessBookingDate,bookingResponseExpiry} from '../services/businessBookingDate.mjs';
const now=Date.parse('2026-12-18T12:00:00Z');
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('date-only booking accepts today in South Africa, with a full-day window and no fixed arrival time',()=>{
 const visit=businessBookingDateWindow('2026-12-18',now);
 assert.deepEqual(visit,{start:Date.parse('2026-12-17T22:00:00Z'),end:Date.parse('2026-12-18T22:00:00Z')});
 assert.equal(isDateOnlyBooking(visit.start,visit.end),true);
 assert.equal(bookingResponseExpiry(visit.start,visit.end,now),visit.end);
 assert.equal(isDateOnlyBooking(visit.start+3600000,visit.end),false);
 assert.doesNotMatch(formatBusinessBookingDate(visit.start,true),/00:00/);
});
test('calendar validation rejects impossible, past and distant dates and uses SA midnight boundary',()=>{
 for(const invalid of ['2026-02-30','2026-12-17','2028-01-01','2026-12-18T10:00',null])assert.equal(businessBookingDateWindow(invalid,now),null);
 assert.equal(businessToday(Date.parse('2026-12-18T22:01:00Z')),'2026-12-19');
 assert.ok(businessBookingDateWindow('2026-12-19',Date.parse('2026-12-18T22:01:00Z')));
});
test('both manager forms and date-only replies use one date, with existing timed bookings retained',()=>{
 for(const p of ['app/business/workspace/providers/[id]/provider-booking-form.tsx','app/business/workspace/requests/[id]/booking-panel.tsx']){
  const form=read(p);assert.match(form,/type="date"/);assert.doesNotMatch(form,/datetime-local|\[end,setEnd\]/);assert.match(form,/visitDate/);
 }
 for(const p of ['app/api/business/provider-bookings/route.ts','app/api/business/bookings/route.ts'])assert.match(read(p),/businessBookingDateWindow/);
 const reply=read('app/business/booking/[token]/reply.tsx');assert.match(reply,/dateOnly\?'date':'datetime-local'/);assert.match(reply,/Accept this date/);
 assert.match(read('app/api/business/bookings/respond/route.ts'),/businessBookingDateWindow\(body.proposedDate\)/);
});