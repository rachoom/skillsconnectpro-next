import test from 'node:test';
import assert from 'node:assert/strict';
import {withVisitDays, visitLabel} from '../services/repairVisits.mjs';

test('approved repair appears on the scheduled list at South African midnight',()=>{
  const requests=[{id:'tap', status:'approved'},{id:'old',status:'scheduled'}];
  const visit={request_id:'tap',status:'confirmed',starts_at:'2027-01-10T22:00:00Z',notes:'private'};
  const result=withVisitDays(requests,[visit],'2027-01-11');
  assert.deepEqual(result,[{...requests[0], visit_days:['2027-01-11']},{...requests[1],visit_days:[]}]);
  assert.match(visitLabel(result[0].visit_days),/11.*2027/);
  assert.equal(visitLabel(result[1].visit_days),'');
  assert.deepEqual(withVisitDays(requests,[{...visit,status:'cancelled'}],'2027-01-11')[0].visit_days,[]);
});

test('only current confirmed appointments on active repairs count, in date order',()=>{
  const statuses=['in_progress','completed','cancelled','closed'];
  const requests=statuses.map(status=>({status,id:status}));
  const booked={request_id:'in_progress',status:'confirmed',starts_at:'2027-01-14T00:00:00Z'};
  const rows=withVisitDays(requests,[
    ...statuses.map(request_id=>({...booked,request_id})),
    {...booked,starts_at:'2027-01-10T21:59:59Z'},
    {...booked,starts_at:'2027-01-10T22:00:00Z'},
    ...['pending','declined','diary','cancelled','proposed'].map(status=>({...booked,status})),
  ],'2027-01-11');
  assert.deepEqual(rows.map(r=>r.visit_days),[['2027-01-11','2027-01-14'],[],[],[]]);
});
