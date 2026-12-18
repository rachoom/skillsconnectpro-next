'use client';
import {useState,type FormEvent} from 'react';
import {businessToday,isDateOnlyBooking,formatBusinessBookingDate} from '@/services/businessBookingDate.mjs';
export function BookingReply({token,company,contractor,title,start,end,notes}:{token:string;company:string;contractor:string;title:string;start:string;end:string;notes:string}){
 const dateOnly=isDateOnlyBooking(start,end);
 const date=(value:string)=>formatBusinessBookingDate(value,dateOnly,true);
 const [decision,setDecision]=useState<'accept'|'decline'|'propose'>('accept');
 const [proposed,setProposed]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState('');
 async function submit(e:FormEvent){e.preventDefault();if(!window.confirm('Send this response to the property manager?'))return;setBusy(true);setError('');
  try{
   const t=decision==='propose'&&!dateOnly&&proposed?new Date(proposed+'+02:00').toISOString():null;
   const resp=await fetch('/api/business/bookings/respond',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,decision,proposedAt:t,proposedDate:decision==='propose'&&dateOnly?proposed:null,note,confirm:true})});
   const payload=await resp.json();if(!resp.ok)throw Error(payload.error||'Could not send your response.');
   setDone(decision==='accept'?'Booking accepted. The manager can see your confirmation.':decision==='decline'?'Booking declined. The manager can see your response.':(dateOnly?'Your suggested date was sent to the manager for approval.':'Your suggested time was sent to the manager for approval.'));
  }catch(e){setError(e instanceof Error?e.message:'Unable to save.');}finally{setBusy(false);}
 }
 return <main style={{minHeight:'100vh',background:'#050505',color:'#f5f0e4',padding:'30px 16px',fontFamily:'system-ui,sans-serif'}}><article style={{maxWidth:650,margin:'auto',padding:'clamp(22px,5vw,40px)',border:'1px solid #b79338',borderRadius:22,background:'#131313'}}>
 <span style={{color:'#ffd82c',fontSize:12,letterSpacing:2,fontWeight:800}}>SKILLS CONNECT PRO · CONTRACTOR BOOKING</span><h1 style={{color:'#ffdb22',fontSize:'clamp(2rem,6vw,3rem)',lineHeight:1.1}}>Booking request</h1>
 <p>{company} has requested a visit from {contractor}.</p><h2 style={{color:'#f7db73'}}>{title}</h2>{dateOnly?<p><strong>Date needed:</strong> {date(start)}</p>:<><p><strong>Start:</strong> {date(start)}</p><p><strong>End:</strong> {date(end)}</p></>}{notes&&<p style={{whiteSpace:'pre-wrap'}}><strong>Notes:</strong> {notes}</p>}
 {done?<p role="status" style={{padding:18,border:'1px solid #ffd82c',borderRadius:12,color:'#f8e78e'}}>{done}</p>:<form onSubmit={submit} style={{display:'grid',gap:14,marginTop:25}}>
 <label style={{display:'grid',gap:6}}>Your response<select value={decision} onChange={e=>setDecision(e.target.value as typeof decision)} style={{minHeight:48,padding:10,background:'#1e1e1e',color:'#fff',border:'1px solid #b79338',borderRadius:8}}><option value="accept">{dateOnly?'Accept this date':'Accept this time'}</option><option value="decline">Decline the booking</option><option value="propose">{dateOnly?'Suggest another date':'Suggest another time'}</option></select></label>
 {decision==='propose'&&<label style={{display:'grid',gap:7}}>{dateOnly?'Suggested date':'Suggested date and time'}<input required type={dateOnly?'date':'datetime-local'} min={dateOnly?businessToday():undefined} value={proposed} onChange={e=>setProposed(e.target.value)} style={{minHeight:48,padding:10,background:'#1e1e1e',color:'#fff',border:'1px solid #b79338',borderRadius:8}}/></label>}
 <label style={{display:'grid',gap:7}}>Message to manager (optional)<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={500} rows={3} style={{padding:10,background:'#1e1e1e',color:'#fff',border:'1px solid #b79338',borderRadius:8}}/></label>
 {error&&<p role="alert" style={{color:'#ffbba9'}}>{error}</p>}<button disabled={busy} style={{minHeight:48,border:0,borderRadius:10,background:'#ffda22',color:'#111',fontWeight:800,cursor:'pointer'}}>{busy?'Sending…':'Confirm response'}</button></form>}
 <p style={{fontSize:12,color:'#d0c7b0',marginTop:28}}>This private link is for the named contractor. Please do not forward it. No payment is requested through this page.</p>
 </article></main>;
}
