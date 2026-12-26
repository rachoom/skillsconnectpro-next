import {createHash,randomBytes} from 'node:crypto';
import {NextResponse} from 'next/server';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {readBoundedJson,publicRequestError} from '@/services/publicRequestGuard';
import {bodyComponent,getMetaWhatsAppConfiguration,publicMarketplaceUrl,sendMetaWhatsAppTemplate} from '@/services/marketplace/metaWhatsApp';
import {normaliseWhatsAppRecipient,isPlausibleWhatsAppRecipient} from '@/services/marketplace/whatsappPolicy.js';

import {businessBookingDateWindow,isDateOnlyBooking,formatBusinessBookingDate,bookingResponseExpiry} from '@/services/businessBookingDate.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str=(v:unknown,max=500)=>typeof v==='string'?v.trim().slice(0,max):'';
const reply=(error:string,status:number)=>NextResponse.json({error},{status,headers:{'Cache-Control':'no-store'}});
const validDate=(value:unknown)=>{if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value))return NaN;return Date.parse(value);};
async function audit(db:ReturnType<typeof getSupabaseAdmin>,org:string,req:string,user:string,action:string,detail:string){
 const {error}=await db.from('business_activity').insert({organisation_id:org,request_id:req,actor_id:user,event_type:action,detail});
 if(error)console.error('Booking audit unavailable:',error.message);
}

export async function POST(request:Request){
 const origin=request.headers.get('origin');
 if(origin&&origin!==new URL(request.url).origin)return reply('Cross-origin request.',403);
 const {supabase,user}=await getAuthenticatedAccount();
 if(!user)return reply('Please sign in.',401);
 try{
  const body=await readBoundedJson(request,4000);
  const org=str(body.organisationId,50),req=str(body.requestId,50);
  if(!uuid.test(org)||!uuid.test(req))return reply('Choose a valid maintenance request.',400);
  const member=await supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle();
  if(member.error||!member.data||!['owner','manager','coordinator'].includes(member.data.role))return reply('Only your business manager or coordinator may schedule work.',403);
  const db=getSupabaseAdmin();
  const job=await db.from('business_requests').select('id,title,status').eq('organisation_id',org).eq('id',req).maybeSingle();
  if(job.error||!job.data||['closed','cancelled','completed'].includes(job.data.status))return reply('This maintenance request is not available for booking.',404);
  const action=str(body.action,40);
  if(action==='resend_manual'){
   const bookingId=str(body.bookingId,50);
   if(!uuid.test(bookingId))return reply('Choose a booking.',400);
   const existing=await db.from('business_bookings').select('id,status,delivery_status,contractor_id,marketplace_provider_id,starts_at,ends_at').eq('id',bookingId).eq('organisation_id',org).eq('request_id',req).maybeSingle();
   if(existing.error||!existing.data||existing.data.marketplace_provider_id||existing.data.status!=='pending'||existing.data.delivery_status!=='manual_required')return reply('This booking is no longer awaiting manual delivery.',409);
   const c=await db.from('business_contractors').select('display_name,contact_phone').eq('id',existing.data.contractor_id).eq('organisation_id',org).maybeSingle();
   const phone=normaliseWhatsAppRecipient(c.data?.contact_phone);
   if(!c.data||!isPlausibleWhatsAppRecipient(phone))return reply('A valid contractor WhatsApp number is required.',400);
   const token=randomBytes(32).toString('base64url');
   const hash=createHash('sha256').update(token).digest('hex');
   const dateOnly=isDateOnlyBooking(existing.data.starts_at,existing.data.ends_at);
   const expires=dateOnly?bookingResponseExpiry(Date.parse(existing.data.starts_at),Date.parse(existing.data.ends_at)):Date.now()+30*86400000;
   if(expires<=Date.now())return reply('This visit date has passed. Create a new booking request.',409);
   const changed=await db.from('business_bookings').update({response_token_hash:hash,token_expires_at:new Date(expires).toISOString(),updated_at:new Date().toISOString()}).eq('id',bookingId).eq('organisation_id',org).eq('status','pending').eq('delivery_status','manual_required').select('id').maybeSingle();
   if(changed.error||!changed.data)return reply('Could not refresh the booking link.',409);
   const bookingUrl=publicMarketplaceUrl()+'/business/booking/'+encodeURIComponent(token);
   const label=formatBusinessBookingDate(existing.data.starts_at,dateOnly);
   const message='Hello '+c.data.display_name+', '+job.data.title+' has been requested for '+label+'. Please accept, decline or suggest another date or time: '+bookingUrl;
   return NextResponse.json({ok:true,status:'pending',delivery:'manual_required',manualUrl:'https://wa.me/'+phone+'?text='+encodeURIComponent(message),message:'Open WhatsApp and press Send. The previous booking link is no longer valid.'});
  }
  if(action==='confirm_proposal'||action==='cancel_booking'){
   const bookingId=str(body.bookingId,50);
   if(!uuid.test(bookingId))return reply('Choose a booking.',400);
   const existing=await db.from('business_bookings').select('id,status,starts_at,ends_at,proposed_starts_at,contractor_id,marketplace_provider_id').eq('id',bookingId).eq('organisation_id',org).eq('request_id',req).maybeSingle();
   if(existing.error||!existing.data)return reply('Booking not found.',404);
   if(action==='confirm_proposal'){
    if(existing.data.marketplace_provider_id)return reply('Use the SCP provider confirmation workflow to request the suggested time.',409);
    if(existing.data.status!=='proposed'||!existing.data.proposed_starts_at)return reply('No proposed time is waiting for confirmation.',409);
    const duration=Date.parse(existing.data.ends_at)-Date.parse(existing.data.starts_at);
    const proposed=Date.parse(existing.data.proposed_starts_at);
    const dateOnly=isDateOnlyBooking(existing.data.starts_at,existing.data.ends_at);
    if(!Number.isFinite(proposed)||(dateOnly?proposed+duration<=Date.now():proposed<Date.now()-300000))return reply('The suggested time has passed. Create a new booking request.',409);
    const updated=await db.from('business_bookings').update({status:'confirmed',starts_at:new Date(proposed).toISOString(),ends_at:new Date(proposed+duration).toISOString(),updated_at:new Date().toISOString()}).eq('id',bookingId).eq('organisation_id',org).eq('status','proposed').select('id').maybeSingle();
    if(updated.error||!updated.data)return reply('Booking changed. Refresh and try again.',409);
    await audit(db,org,req,user.id,'booking_confirmed','Manager accepted the contractor’s proposed time. Contractor must be informed of acceptance.');
    const contact=await db.from('business_contractors').select('display_name,contact_phone').eq('id',existing.data.contractor_id).eq('organisation_id',org).maybeSingle();
    const recipient=normaliseWhatsAppRecipient(contact.data?.contact_phone);
    if(contact.data&&isPlausibleWhatsAppRecipient(recipient)){
     const label=formatBusinessBookingDate(proposed,dateOnly);
     const note='Hello '+contact.data.display_name+', the property manager accepted your suggested date or time for '+job.data.title+': '+label+'. Please confirm directly with the manager if details change.';
     return NextResponse.json({ok:true,status:'confirmed',delivery:'manual_required',manualUrl:'https://wa.me/'+recipient+'?text='+encodeURIComponent(note)});
    }
    return NextResponse.json({ok:true,status:'confirmed',message:'Confirmed in the system. Please contact the contractor to communicate acceptance.'});
   }
   if(!['diary','pending','proposed','confirmed','declined'].includes(existing.data.status))return reply('Booking already closed.',409);
   const updated=await db.from('business_bookings').update({status:'cancelled',response_token_hash:null,updated_at:new Date().toISOString()}).eq('id',bookingId).eq('organisation_id',org).eq('status',existing.data.status).select('id').maybeSingle();
   if(updated.error||!updated.data)return reply('Booking changed. Refresh and try again.',409);
   await audit(db,org,req,user.id,'booking_cancelled','Booking cancelled in the workspace. Contractor notifications are not sent for cancellations.');
   return NextResponse.json({ok:true,status:'cancelled'});
  }
  const mode=str(body.mode,20);
  if(!['diary','request','confirmed'].includes(mode))return reply('Choose how you want to schedule the visit.',400);
  const visit=body.visitDate===undefined?null:businessBookingDateWindow(body.visitDate);
  if(body.visitDate!==undefined&&!visit)return reply('Choose a visit date from today onward (up to one year ahead).',400);
  const start=visit?.start??validDate(body.startsAt),end=visit?.end??validDate(body.endsAt);
  if(!visit&&(!Number.isFinite(start)||!Number.isFinite(end)||start<Date.now()-60000||start>Date.now()+365*86400000||end<=start||end-start>24*3600000))return reply('Choose a valid visit date from today onward.',400);
  const dateOnly=isDateOnlyBooking(start,end);
  const contractorId=str(body.contractorId,50);
  let contractor:{id:string;display_name:string;contact_phone:string}|null=null;
  if(contractorId){
   if(!uuid.test(contractorId))return reply('Choose a contractor from your own directory.',400);
   const match=await db.from('business_contractors').select('id,display_name,contact_phone').eq('id',contractorId).eq('organisation_id',org).maybeSingle();
   if(match.error||!match.data)return reply('Contractor not found in your directory.',400);
   contractor=match.data;
  }
  if(mode!=='diary'&&!contractor)return reply('Choose a contractor first.',400);
  if(mode==='confirmed'&&body.managerConfirmed!==true)return reply('Please confirm that you already agreed this appointment with the contractor.',400);
  if(mode==='request'&&body.confirmSend!==true)return reply('Please confirm before requesting a booking.',400);
  const phone=normaliseWhatsAppRecipient(contractor?.contact_phone);
  if(mode==='request'&&!isPlausibleWhatsAppRecipient(phone))return reply('Add a valid WhatsApp phone number to the contractor’s private record before sending.',400);
  const token=mode==='request'?randomBytes(32).toString('base64url'):null;
  const tokenHash=token?createHash('sha256').update(token).digest('hex'):null;
  const notes=str(body.notes,1000);
  if(mode!=='diary'){
   const approvals=await db.from('business_quotes').select('id,status').eq('organisation_id',org).eq('request_id',req);
   if(approvals.error)return reply('Unable to check quotation approval.',503);
   if((approvals.data||[]).length&&!approvals.data?.some(q=>q.status==='approved'))
      return reply('Approve a quotation before booking a contractor. You can still save an internal diary entry.',409);
  }
  const status=mode==='diary'?'diary':mode==='confirmed'?'confirmed':'pending';
  const {data:row,error}=await db.from('business_bookings').insert({
   organisation_id:org,request_id:req,contractor_id:contractor?.id??null,
   starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString(),notes,status,
   delivery_status:mode==='request'?'manual_required':'not_requested',
   response_token_hash:tokenHash,token_expires_at:token?new Date(dateOnly?bookingResponseExpiry(start,end):Date.now()+30*86400000).toISOString():null,created_by:user.id
  }).select('id').single();
  if(error||!row){console.error('Booking save failed:',error?.message);return reply('Could not save booking. The bookings database may need to be activated.',503);}
  await audit(db,org,req,user.id,'booking_created',mode==='diary'?'Saved to diary; no notification sent.':mode==='confirmed'?'Manager recorded an already-agreed visit.':'Booking request created; delivery pending.');
  if(mode!=='request'||!token)return NextResponse.json({ok:true,status,delivery:'not_requested'});
  const bookingUrl=publicMarketplaceUrl()+'/business/booking/'+encodeURIComponent(token);
  const startLabel=formatBusinessBookingDate(start,dateOnly);
  const message='Hello '+contractor!.display_name+', '+job.data.title+' has been requested for '+startLabel+'. Please accept, decline or suggest another date or time: '+bookingUrl;
  const manualUrl='https://wa.me/'+phone+'?text='+encodeURIComponent(message);
  // Automated sends are opt-in only, with a separate approved Meta template.
  if(process.env.BUSINESS_BOOKING_WHATSAPP_ENABLED==='true'&&process.env.META_WHATSAPP_BOOKING_TEMPLATE_NAME){
   const config=getMetaWhatsAppConfiguration('Business booking');
   if(config){
    try{
     const send=await sendMetaWhatsAppTemplate({config,to:phone,templateName:process.env.META_WHATSAPP_BOOKING_TEMPLATE_NAME,templateLanguage:process.env.META_WHATSAPP_BOOKING_TEMPLATE_LANGUAGE||'en',components:[bodyComponent([contractor!.display_name,job.data.title,startLabel,bookingUrl])]});
     if(send.status==='sent'){
      await db.from('business_bookings').update({delivery_status:'sent',delivery_message_id:send.externalMessageId}).eq('id',row.id);
      await audit(db,org,req,user.id,'booking_sent','WhatsApp booking request submitted to Meta Cloud API.');
      return NextResponse.json({ok:true,status:'pending',delivery:'sent'});
     }
     console.error('Business booking WhatsApp unavailable:',send.reason);
    }catch(e){console.error('Business booking WhatsApp attempt failed:',e);}
   }
  }
  return NextResponse.json({ok:true,status:'pending',delivery:'manual_required',manualUrl,
   message:'Booking saved. Open WhatsApp and press Send to contact the contractor; it has NOT been automatically sent.'});
 }catch(error){const expected=publicRequestError(error);if(expected)return expected;console.error('Business booking error:',error);return reply('Booking unavailable. Try again.',503);}
}
