'use client';
import {useState,type FormEvent} from 'react';
import Link from 'next/link';
import {businessProviderDirectoryHref,businessProviderBookingHref} from '@/services/businessProviderBooking.mjs';
import {useRouter} from 'next/navigation';
import {BusinessRecordTile} from '../../business-record-tile';
import type {BusinessContractor} from '../../types';
import styles from '../../workspace.module.css';

type Booking={id:string;starts_at:string;ends_at:string;notes:string;status:'diary'|'pending'|'confirmed'|'declined'|'proposed'|'cancelled';delivery_status:string;contractor_id:string|null;marketplace_provider_id:number|null;marketplace_provider_name:string|null;proposed_starts_at:string|null;proposed_notes:string|null;created_at:string;token_expires_at:string|null};
import {businessToday,businessBookingDateWindow,isDateOnlyBooking,formatBusinessBookingDate as fmt} from '@/services/businessBookingDate.mjs';
export function BookingPanel({linkedApproval=false,organisationId,requestId,contractors,bookings,canManage,assignedContractorId,preferredProviderId,preferredProviderName}:{linkedApproval?:boolean;organisationId:string;requestId:string;contractors:BusinessContractor[];bookings:Booking[];canManage:boolean;assignedContractorId?:string|null;preferredProviderId?:number|null;preferredProviderName?:string|null}){
 const router=useRouter(),[visitDate,setVisitDate]=useState(''),[contractor,setContractor]=useState(assignedContractorId||''),[notes,setNotes]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[manualUrl,setManualUrl]=useState('');
 async function post(payload:Record<string,unknown>){
  setBusy(true);setError('');setMessage('');setManualUrl('');
  try{
   const response=await fetch(payload.action==='agreed_visit'?'/api/business/records':'/api/business/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organisationId,requestId,...payload})});
   const result=await response.json();if(!response.ok)throw Error(result.error||'Could not save the booking.');
   if(result.delivery==='manual_required'){
    setManualUrl(result.manualUrl);
    setMessage(result.message|| (result.status==='confirmed'?'Appointment confirmed. Open WhatsApp below and press Send to tell the contractor.':'Booking request saved, but NOT sent. Open WhatsApp below and press Send to contact the contractor.'));
   }else if(result.delivery==='sent'){setMessage('WhatsApp booking request sent. Await the contractor’s reply.');}
   else if(payload.action==='agreed_visit'){
    setVisitDate('');setMessage('Agreed visit recorded. The date is visible to the provider and linked tenant. No message was sent.');
   }else if(payload.action==='cancel_booking'){setMessage('Booking cancelled. Contact the contractor separately.');}
   else {setMessage(result.status==='diary'?'Saved to your diary. Nobody was contacted.':'Confirmed appointment recorded. Nobody was contacted.');}
   router.refresh();
  }catch(e){setError(e instanceof Error?e.message:'Something went wrong.');}finally{setBusy(false);}
 }
 async function confirmProviderProposal(bookingId:string,providerId:number){
  if(busy)return;setBusy(true);setError('');setMessage('');setManualUrl('');
  try{const r=await fetch('/api/business/provider-bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organisationId,requestId,providerId,proposalId:bookingId,confirmSend:true})});const j=await r.json();if(!r.ok)throw Error(j.error||'Unable to request time.');setMessage(j.message);router.refresh();}catch(e){setError(e instanceof Error?e.message:'Unable to request time.');}finally{setBusy(false);}
 }
 function recordAgreedVisit(){
  const visit=businessBookingDateWindow(visitDate);
  if(!visit){setError('Choose a date from today through the next year.');return;}
  if(!window.confirm('Has '+preferredProviderName+' already agreed to '+fmt(visit.start,true)+'? This records the appointment without sending a message.'))return;
  void post({action:'agreed_visit',providerId:preferredProviderId,visitDate,confirm:true});
 }
 function submit(e:FormEvent<HTMLFormElement>,mode:'diary'|'request'|'confirmed'){
  e.preventDefault();
  const visit=businessBookingDateWindow(visitDate);
  if(!visit){setError('Choose a visit date from today onward.');return;}
  if(mode!=='diary'&&!contractor){setError('Choose a contractor first.');return;}
  if(mode==='request'){
   const c=contractors.find(c=>c.id===contractor);
   if(!window.confirm('Send a booking request to '+(c?.display_name||'this contractor')+' for '+fmt(visit.start,true)+'? The contractor must accept or suggest another date.'))return;
  }
  if(mode==='confirmed'&&!window.confirm('Has this contractor already agreed to this date? This marks it confirmed WITHOUT sending a notification.'))return;
  void post({mode,visitDate,contractorId:contractor||null,notes,confirmSend:mode==='request',managerConfirmed:mode==='confirmed'});
 }
 return <section className={styles.panel} id="request-bookings" tabIndex={-1} data-business-scroll-target>
 <h2>Contractor scheduling</h2>{preferredProviderId&&preferredProviderName?<div className={styles.recordGrid}><BusinessRecordTile icon="contractors" label={preferredProviderName+' (SCP)'} status="Preferred provider" description={canManage?'Selected for this request. Confirm availability before arranging a visit.':'Selected for this request.'} {...(canManage?{href:businessProviderBookingHref(organisationId,preferredProviderId,requestId),actionLabel:'Request availability'}:{})}/></div>:assignedContractorId?<p className={styles.fine}>Assigned contractor: {contractors.find(c=>c.id===assignedContractorId)?.display_name||'Your contractor'}</p>:null}{canManage&&!linkedApproval&&<Link className={styles.button} href={businessProviderDirectoryHref(organisationId,requestId)}>Invite an SCP provider →</Link>}{canManage&&<p className={styles.fine}>Save a diary entry, request confirmation or record a visit you already arranged.</p>}
 {bookings.length?<div className={styles.recordGrid}>{bookings.map(b=>{
  const name=b.marketplace_provider_name?b.marketplace_provider_name+' (SCP)':contractors.find(c=>c.id===b.contractor_id)?.display_name||'Internal diary';
  const dateOnly=isDateOnlyBooking(b.starts_at,b.ends_at);
  const expired=b.status==='pending'&&!!b.token_expires_at&&Date.parse(b.token_expires_at)<Date.now();
  return <BusinessRecordTile key={b.id} icon="scheduling" label={name} status={b.status==='pending'?(expired?'Link expired':b.delivery_status==='failed'?'Delivery unconfirmed':'Awaiting contractor'):b.status==='diary'?'Diary only':b.status==='confirmed'?'Confirmed':b.status==='proposed'?(dateOnly?'New date suggested':'New time suggested'):b.status==='declined'?'Declined':'Cancelled'} description={(dateOnly?fmt(b.starts_at,true):fmt(b.starts_at)+' – '+fmt(b.ends_at))+' · '+(b.delivery_status==='sent'?'WhatsApp sent':b.delivery_status==='manual_required'||b.delivery_status==='failed'?'WhatsApp delivery not confirmed':'No message sent')}>
  {b.notes&&<p className={styles.fine}>{b.notes}</p>}{b.proposed_starts_at&&<p className={styles.fine}>Contractor suggests: {fmt(b.proposed_starts_at,dateOnly)}</p>}{b.proposed_notes&&<p className={styles.fine}>Provider reply: {b.proposed_notes}</p>}
  {canManage&&<span className={styles.actions}>{b.status==='proposed'&&<button disabled={busy} type="button" onClick={()=>{if(b.marketplace_provider_id){if(window.confirm('Send the suggested '+(dateOnly?'date':'time')+' back to the SCP provider for confirmation?'))void confirmProviderProposal(b.id,b.marketplace_provider_id);}else if(window.confirm('Confirm the contractor’s suggested '+(dateOnly?'date':'time')+'?'))void post({action:'confirm_proposal',bookingId:b.id});}}>{(b.marketplace_provider_id?'Request suggested ':'Accept suggested ')+(dateOnly?'date':'time')}</button>}{!b.marketplace_provider_id&&b.status==='pending'&&b.delivery_status==='manual_required'&&<button disabled={busy} type="button" onClick={()=>{if(window.confirm('Create a new private booking link and open WhatsApp to send it? The old link will stop working.'))void post({action:'resend_manual',bookingId:b.id});}}>Send via WhatsApp</button>}{b.status!=='cancelled'&&<button disabled={busy} type="button" onClick={()=>{if(window.confirm('Cancel this booking record? This does NOT notify the contractor; contact them separately if needed.'))void post({action:'cancel_booking',bookingId:b.id});}}>Cancel record</button>}</span>}</BusinessRecordTile>;})}</div>:<div className={styles.empty}>No visits entered yet.</div>}
 {canManage&&<form className={styles.form} id="request-booking-form" tabIndex={-1} data-business-scroll-target onSubmit={e=>submit(e,'diary')}><h2>Plan a visit</h2>
 {!linkedApproval&&<label>Contractor (optional for diary)<select value={contractor} onChange={e=>setContractor(e.target.value)}><option value="">No contractor selected</option>{contractors.map(c=><option key={c.id} value={c.id}>{c.display_name}{c.contact_phone?' · '+c.contact_phone:''}</option>)}</select></label>}
 <label>Date needed<input type="date" required min={businessToday()} value={visitDate} onChange={e=>setVisitDate(e.target.value)}/></label>
 {linkedApproval&&preferredProviderId?<div>
   <p className={styles.fine}>Only record a date already agreed with {preferredProviderName}. This updates the linked job and tenant portal without sending a message.</p>
   <div className={styles.actions}>
    <button disabled={busy} type="button" onClick={recordAgreedVisit}>Record agreed SCP visit</button>
    <button disabled={busy} type="submit">Save to Diary</button>
   </div>
 </div>:<>
 <label>Private scheduling notes<textarea maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Access instructions or visit details" /></label>
 <p className={styles.fine}>A diary entry never contacts a contractor. Booking requests use the contractor’s saved WhatsApp number. A contractor must accept before a requested visit is confirmed.</p>
 <div className={styles.actions}><button disabled={busy} type="submit">Save to Diary</button><button disabled={busy} type="button" onClick={e=>{const form=e.currentTarget.closest('form');if(form?.reportValidity())submit(e as unknown as FormEvent<HTMLFormElement>,'request');}}>Send Booking Request</button><button disabled={busy} type="button" onClick={e=>{const form=e.currentTarget.closest('form');if(form?.reportValidity())submit(e as unknown as FormEvent<HTMLFormElement>,'confirmed');}}>Already Confirmed</button></div></>}
 </form>}
 {message&&<p className={styles.success} role="status">{message}</p>}{manualUrl&&<a className={styles.button} href={manualUrl} target="_blank" rel="noopener noreferrer">Open WhatsApp &amp; press Send ↗</a>}{error&&<p className={styles.alert} role="alert">{error}</p>}
 </section>;
}
