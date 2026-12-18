'use client';
import {useState,useRef,type FormEvent} from 'react';
import Link from 'next/link';
import styles from '../../workspace.module.css';
import {businessToday,businessBookingDateWindow,formatBusinessBookingDate} from '@/services/businessBookingDate.mjs';
export function ProviderBookingForm({org,providerId,name,jobs,requestId}:{org:string;providerId:number;name:string;jobs:{id:string;label:string}[];requestId?:string}){
 const [job,setJob]=useState(jobs.some(j=>j.id===requestId)?requestId||'':jobs.length===1?jobs[0].id:'');
 const [visitDate,setVisitDate]=useState(''),[notes,setNotes]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState<{delivery:string;message:string}|null>(null);
 const sending=useRef(false);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(sending.current||result)return;
  const visit=businessBookingDateWindow(visitDate);
  if(!job||!visit){setError('Select a maintenance request and a visit date from today onward.');return;}
  if(!window.confirm('Send an SCP WhatsApp invitation to '+name+' for '+formatBusinessBookingDate(visit.start,true)+'? Your request title, requested date and visit notes will be visible to this provider. No expenditure is approved.'))return;
  sending.current=true;setBusy(true);setError('');
  try{const r=await fetch('/api/business/provider-bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organisationId:org,requestId:job,providerId,visitDate,notes,confirmSend:true})});const payload=await r.json();if(!r.ok)throw Error(payload.error||'Invitation unavailable.');setResult(payload);}
  catch(e){setError(e instanceof Error?e.message:'Unable to send.');}finally{sending.current=false;setBusy(false);}
 }
 if(!jobs.length)return <section id="provider-booking-form" tabIndex={-1} className={styles.panel}><h2>Create a maintenance request first</h2><p>Keep the invitation and the provider’s reply attached to the work it relates to.</p><Link className={styles.button} href={'/business/workspace?org='+encodeURIComponent(org)+'&tab=requests'}>Create maintenance request →</Link></section>;
 return <form id="provider-booking-form" data-business-scroll-target tabIndex={-1} className={styles.form} onSubmit={submit}>
  <span className={styles.eyebrow}>One provider · one invitation</span><h2>Request availability</h2>
  <label>Maintenance request<select required value={job} onChange={e=>setJob(e.target.value)} disabled={busy||!!result}><option value="">Choose a maintenance request</option>{jobs.map(j=><option value={j.id} key={j.id}>{j.label}</option>)}</select></label>
  <label>Date needed<input type="date" required min={businessToday()} value={visitDate} disabled={busy||!!result} onChange={e=>setVisitDate(e.target.value)}/></label>
  <label>Visit notes shared with the provider<textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength={1000} disabled={busy||!!result} placeholder="Describe the work or inspection required. Avoid tenant or sensitive personal details."/></label>
  <p className={styles.fine}>The named provider receives a private response link to accept, decline or suggest another date. No other provider is contacted, and no quotation or payment is approved.</p>
  {error&&<p role="alert" className={styles.alert}>{error}</p>}
  {result?<><p role="status" className={result.delivery==='sent'?styles.success:styles.alert}>{result.message}</p><Link className={styles.button} href={'/business/workspace/requests/'+encodeURIComponent(job)+'?org='+encodeURIComponent(org)+'#request-bookings'}>View booking and responses →</Link></>:<><button type="submit" disabled={busy}>{busy?'Sending invitation…':'Confirm & send booking request'}</button>{job&&<Link href={'/business/workspace/requests/'+encodeURIComponent(job)+'?org='+encodeURIComponent(org)+'#request-bookings'}>See existing bookings</Link>}</>}
 </form>;
}
