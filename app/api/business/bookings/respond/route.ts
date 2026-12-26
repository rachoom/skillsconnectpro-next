import {createHash} from 'node:crypto';
import {NextResponse} from 'next/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {readBoundedJson,publicRequestError,enforcePublicRequestLimit} from '@/services/publicRequestGuard';

import {businessBookingDateWindow,isDateOnlyBooking} from '@/services/businessBookingDate.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const send=(error:string,status:number)=>NextResponse.json({error},{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request){
 const limit=await enforcePublicRequestLimit(request,'business_booking_reply',25,3600);
 if(limit)return limit;
 try{
  const body=await readBoundedJson(request,2000);
  const token=typeof body.token==='string'?body.token:'';
  if(!/^[A-Za-z0-9_-]{43}$/.test(token))return send('Booking link is invalid.',400);
  const decision=body.decision;
  if(!['accept','decline','propose'].includes(String(decision)))return send('Choose a response.',400);
  if(body.confirm!==true)return send('Please confirm your reply.',400);
  const db=getSupabaseAdmin(),hash=createHash('sha256').update(token).digest('hex');
  const {data:booking,error}=await db.from('business_bookings').select('id,organisation_id,request_id,starts_at,ends_at,status,token_expires_at').eq('response_token_hash',hash).maybeSingle();
  if(error||!booking||booking.status!=='pending'||!booking.token_expires_at||Date.parse(booking.token_expires_at)<Date.now())return send('This booking request has expired or has already been answered.',410);
  let proposed:string|null=null;
  if(decision==='propose'){
   if(isDateOnlyBooking(booking.starts_at,booking.ends_at)){
    const visit=businessBookingDateWindow(body.proposedDate);
    if(!visit)return send('Choose a suggested date from today onward.',400);
    proposed=new Date(visit.start).toISOString();
   }else{
    const raw=typeof body.proposedAt==='string'?body.proposedAt:'';
    const t=Date.parse(raw);
    if(!/^\d{4}-\d\d-\d\dT/.test(raw)||!Number.isFinite(t)||t<Date.now()||t>Date.now()+365*86400000)return send('Choose a future date and time.',400);
    proposed=new Date(t).toISOString();
   }
  }
  const newStatus=decision==='accept'?'confirmed':decision==='decline'?'declined':'proposed';
  const updated=await db.from('business_bookings').update({
   status:newStatus,response_token_hash:null,proposed_starts_at:proposed,
   proposed_notes:typeof body.note==='string'?body.note.trim().slice(0,500):null,
   responded_at:new Date().toISOString(),updated_at:new Date().toISOString()
  }).eq('id',booking.id).eq('response_token_hash',hash).eq('status','pending').select('id').maybeSingle();
  if(updated.error?.code==='55P03')return send('The request is being updated. Refresh before replying.',409);
  if(updated.error||!updated.data)return send('This booking is no longer open for replies.',409);
  const act=await db.from('business_activity').insert({organisation_id:booking.organisation_id,request_id:booking.request_id,actor_id:null,
   event_type:'contractor_booking_reply',detail:decision==='accept'?'Contractor accepted the booking.':decision==='decline'?'Contractor declined the booking.':'Contractor suggested another date or time.'});
  if(act.error)console.error('Booking response audit failed:',act.error.message);
  return NextResponse.json({ok:true,status:newStatus},{headers:{'Cache-Control':'no-store'}});
 }catch(error){const known=publicRequestError(error);if(known)return known;console.error('Booking response failed:',error);return send('Unable to record your response.',503);}
}
