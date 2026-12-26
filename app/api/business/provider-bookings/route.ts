import {createHash,randomBytes} from 'node:crypto';
import {NextResponse} from 'next/server';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {readBoundedJson,publicRequestError,enforcePublicRequestLimit} from '@/services/publicRequestGuard';
import {bodyComponent,getMetaWhatsAppConfiguration,publicMarketplaceUrl,sendMetaWhatsAppTemplate} from '@/services/marketplace/metaWhatsApp';
import {normaliseWhatsAppRecipient,isPlausibleWhatsAppRecipient} from '@/services/marketplace/whatsappPolicy.js';
import {providerAutoSendApplies,reserveProviderSendBudget,withMarketplaceLease,MarketplaceBusyError} from '@/services/marketplace/dispatchSafeguards';
import {normaliseBusinessProviderId,validBusinessBookingWindow,providerName} from '@/services/businessProviderBooking.mjs';

import {businessBookingDateWindow,businessToday,isDateOnlyBooking,formatBusinessBookingDate,bookingResponseExpiry} from '@/services/businessBookingDate.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const id=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():'';
const text=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
const response=(error:string,status:number)=>NextResponse.json({error},{status,headers:{'Cache-Control':'no-store'}});
const fmt=formatBusinessBookingDate;
export async function POST(request:Request){
 const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return response('Cross-origin request.',403);
 const {supabase,user}=await getAuthenticatedAccount();if(!user)return response('Please sign in.',401);
 let phase='validation',deliveryAttempted=false;
 try{
  const b=await readBoundedJson(request,4000),org=id(b.organisationId),req=id(b.requestId),providerId=normaliseBusinessProviderId(b.providerId),proposalId=id(b.proposalId);
  if(!org||!req||!providerId||b.confirmSend!==true)return response('Select a provider and maintenance request, then confirm sending the invitation.',400);
  const member=await supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle();
  if(member.error||!member.data||!['owner','manager','coordinator'].includes(member.data.role))return response('Only an authorised manager or coordinator can invite a provider.',403);
  const limited=await enforcePublicRequestLimit(request,'business_marketplace_booking',10,3600);if(limited)return limited;
  const config=getMetaWhatsAppConfiguration('SCP provider booking'),templateName=process.env.META_WHATSAPP_TEMPLATE_NAME?.trim(),templateLanguage=process.env.META_WHATSAPP_TEMPLATE_LANGUAGE?.trim();
  if(!config||!templateName||!templateLanguage||!providerAutoSendApplies(new Date().toISOString()))return response('Automated SCP invitations are currently unavailable. Nothing was sent.',503);
  const db=getSupabaseAdmin();
  // Maintenance request IDs are globally unique UUIDs. The database accepts the invitations:<UUID> lease namespace.
  // Serialize invitation creation for each request without disabling duplicate protection or provider budgets.
  phase='lease';
  return await withMarketplaceLease('invitations:'+req,async()=>{
   phase='booking_checks';
   const [job,provider,approvals]=await Promise.all([
    db.from('business_requests').select('id,title,category,status,preferred_marketplace_provider_id').eq('organisation_id',org).eq('id',req).maybeSingle(),
    db.from('artisans').select('id,name,first_name,last_name,category,phone,status,approval_status').eq('id',providerId).eq('status','active').eq('approval_status','approved').maybeSingle(),
    db.from('business_quotes').select('status').eq('organisation_id',org).eq('request_id',req)
   ]);
   if(job.error||!job.data||['closed','cancelled','completed'].includes(job.data.status))return response('Choose an active maintenance request.',404);
   if(provider.error||!provider.data)return response('This provider is no longer available for SCP invitations.',404);
   const phone=normaliseWhatsAppRecipient(provider.data.phone);
   if(!isPlausibleWhatsAppRecipient(phone))return response('This provider cannot receive a WhatsApp invitation through SCP.',409);
   if(approvals.error)return response('Unable to check quotation approval.',503);
   if(approvals.data?.length&&!approvals.data.some(q=>q.status==='approved'))return response('Approve a quotation before booking a contractor.',409);
   // Reject a mismatched recipient before consuming a send allowance. The booking trigger
   // checks again inside the write transaction in case the request changes meanwhile.
   const preferred=job.data.preferred_marketplace_provider_id;
   if(preferred && preferred!==providerId && approvals.data?.some(q=>q.status==='approved')){
     const linked=await supabase.rpc('maintenance_exchange_list',{p_request:req,p_provider:null});
     if(linked.error||!Array.isArray(linked.data))return response('Unable to verify the approved provider. Nothing was sent.',503);
     if(linked.data.some(item=>['approved','invoice submitted','reviewed'].includes(item.status)))
       return response('Choose the provider on the approved quotation. Nothing was sent.',409);
   }
   const visit=b.visitDate===undefined?null:businessBookingDateWindow(b.visitDate);
   if(!proposalId&&b.visitDate!==undefined&&!visit)return response('Choose a visit date from today onward (up to one year ahead).',400);
   let start=visit?.start??Date.parse(text(b.startsAt,50)),end=visit?.end??Date.parse(text(b.endsAt,50)),notes=text(b.notes,1000);
   let proposal:string|null=null;
   if(proposalId){
    const old=await db.from('business_bookings').select('id,starts_at,ends_at,proposed_starts_at,notes').eq('id',proposalId).eq('organisation_id',org).eq('request_id',req).eq('marketplace_provider_id',providerId).eq('status','proposed').maybeSingle();
    if(old.error||!old.data?.proposed_starts_at)return response('The suggested time is no longer available for confirmation.',409);
    proposal=old.data.id;start=Date.parse(old.data.proposed_starts_at);end=start+Date.parse(old.data.ends_at)-Date.parse(old.data.starts_at);notes=old.data.notes||'';
   }else{
    const existing=await db.from('business_bookings').select('id').eq('organisation_id',org).eq('request_id',req).eq('marketplace_provider_id',providerId).in('status',['pending','proposed']).limit(1);
    if(existing.error)return response('Could not check existing bookings.',503);
    if(existing.data?.length)return response('This provider already has a pending or proposed booking for this request. Open the request to view it.',409);
   }
   const dateOnly=isDateOnlyBooking(start,end);
   if(dateOnly?(!businessBookingDateWindow(businessToday(start))):(!validBusinessBookingWindow(start,end)||start<=Date.now()))return response('Choose a valid visit date from today onward.',400);
   phase='dispatch_budget';
   if(!(await reserveProviderSendBudget(providerId)))return response('SCP invitation delivery is paused or the safe sending limit has been reached. Nothing was sent.',429);
   const name=providerName(provider.data),token=randomBytes(32).toString('base64url'),hash=createHash('sha256').update(token).digest('hex');
   const expiry=new Date(bookingResponseExpiry(start,end)).toISOString(),record={organisation_id:org,request_id:req,contractor_id:null,marketplace_provider_id:providerId,marketplace_provider_name:name,starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString(),notes,status:'pending',delivery_status:'failed',response_token_hash:hash,token_expires_at:expiry,proposed_starts_at:null,proposed_notes:null,responded_at:null,updated_at:new Date().toISOString()};
   phase='save_booking';
   const result=proposal?await db.from('business_bookings').update(record).eq('id',proposal).eq('organisation_id',org).eq('status','proposed').select('id').maybeSingle():await db.from('business_bookings').insert({...record,created_by:user.id}).select('id').single();
   if(result.error||!result.data)return response('Could not save the invitation. Nothing was sent.',409);
   const bookingId=result.data.id,bookingUrl=publicMarketplaceUrl()+'/business/booking/'+encodeURIComponent(token);
   // Existing approved six-field provider opportunity template, but a business booking response URL.
   // Do not share the property address, tenant details or the provider's phone number.
   let sent=false;
   phase='delivery';
   try{
    deliveryAttempted=true;
    const delivery=await sendMetaWhatsAppTemplate({config,to:phone,templateName,templateLanguage,components:[bodyComponent([name,job.data.category||'Maintenance','Business maintenance request','Availability request: '+job.data.title+' · '+fmt(start,dateOnly),fmt(Date.parse(expiry)),bookingUrl])]});
    if(delivery.status==='sent'){
     sent=true;
     const updated=await db.from('business_bookings').update({delivery_status:'sent',delivery_message_id:delivery.externalMessageId}).eq('id',bookingId).eq('organisation_id',org);
     if(updated.error)console.error('SCP booking delivery state could not be updated',updated.error.code);
    }else{
     console.error('SCP booking template delivery rejected',delivery.errorCode||'unknown');
    }
   }catch{console.error('SCP booking delivery outcome unavailable');}
   phase='booking_audit';
   await db.from('business_activity').insert({organisation_id:org,request_id:req,actor_id:user.id,event_type:'marketplace_booking_requested',detail:sent?'SCP provider availability request submitted to WhatsApp.':'SCP provider booking saved; WhatsApp delivery not confirmed.'});
   return NextResponse.json({ok:true,bookingId,delivery:sent?'sent':'failed',message:sent?'Invitation sent. The provider can accept, decline or suggest another date or time.':'Booking saved, but delivery could not be confirmed. Review the booking before sending again.'},{headers:{'Cache-Control':'no-store'}});
  });
 }catch(e){const known=publicRequestError(e);if(known)return known;if(e instanceof MarketplaceBusyError)return response('An invitation is already being processed.',409);console.error('SCP booking request failed',phase,e instanceof Error?e.name:'error');
  if(phase==='lease')return response('Booking protection is temporarily unavailable. No WhatsApp invitation was sent. Please try again shortly.',503);
  if(phase==='dispatch_budget')return response('Invitation delivery safeguards are temporarily unavailable. No WhatsApp invitation was sent.',503);
  return response(deliveryAttempted?'Unable to confirm the SCP booking invitation. Check your diary before retrying.':'Unable to prepare the SCP booking invitation. No WhatsApp invitation was sent. Please check your diary before retrying.',503);}
}
