'use client';
import { useEffect,useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock3, Radio, ShieldCheck } from 'lucide-react';
import styles from './ProviderAvailabilityControl.module.css';
type Snapshot={status:string;until:string|null;emergency:boolean;planned:boolean};
const choices=[['available_now','Available now · 1 hour'],['available_today','Available today'],['available_later','Available later · 7 days'],['unavailable','Pause new invitations']];
export function ProviderAvailabilityControl({token}:{token?:string}) {
  const router=useRouter();
  const [saved,setSaved]=useState<Snapshot|null>(null);
  const [status,setStatus]=useState('available_today');
  const [duration,setDuration]=useState('hour');
  const [emergency,setEmergency]=useState(false);
  const [planned,setPlanned]=useState(true);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const endpoint='/api/account/provider-availability';
  useEffect(()=>{
    let active=true;
    fetch(endpoint,{cache:'no-store',headers:token?{'x-scp-opportunity-token':token}:{}}).then(async res=>{
      const data=await res.json();if(!res.ok)throw new Error(data.error||'Could not load availability.');
      if(active){setSaved(data.availability);setStatus(data.availability.status==='unknown'?'available_today':data.availability.status);setEmergency(data.availability.emergency);setPlanned(data.availability.planned);}
    }).catch(error=>{if(active)setMessage(error.message||'Could not load availability.');});
    return()=>{active=false;};
  },[token]);
  async function save(next=status) {
    if(busy||!saved)return;
    setBusy(true);setMessage('');
    try {
      const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(token?{'x-scp-opportunity-token':token}:{})},body:JSON.stringify({status:next,duration,emergency,planned})});
      const data=await res.json();if(!res.ok)throw new Error(data.error||'Could not save availability.');
      setSaved(data.availability);setStatus(next);setMessage('Availability saved. Your existing jobs and replies are unchanged.');if(!token)router.refresh();
    }catch(error){setMessage(error instanceof Error?error.message:'Could not save availability.');}finally{setBusy(false);}
  }
  const paused=saved?.status==='unavailable';
  return <section className={styles.card} data-gold-card aria-label="Business availability">
    <div className={styles.head}><div><span className={styles.eyebrow} data-gold-label><Radio size={14}/> BUSINESS AVAILABILITY</span><h2>Manage new job invitations</h2></div><span className={styles.badge} data-paused={paused}>{!saved?'Checking…':paused?'Paused':saved.status==='unknown'?'Not confirmed':'Accepting jobs'}</span></div>
    <p>Choose when you can take new work. Existing jobs and replies stay available.</p>
    {saved && <><div className={styles.switchRow}><button type="button" data-gold-action disabled={busy} onClick={()=>{if(paused||saved.status==='unknown'){void save('available_today');}else{setStatus('unavailable');setMessage('Choose a pause duration, then save availability.');}}}>{paused||saved.status==='unknown'?'Go available today':'Pause new invitations'}</button><small>{saved.status!=='unknown'&&saved.until?'Until '+new Date(saved.until).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg',dateStyle:'medium',timeStyle:'short'}):paused?'Until manually resumed':'Availability is not confirmed indefinitely.'}</small></div>
    <label className={styles.label}>Availability<select value={status} onChange={event=>setStatus(event.target.value)} disabled={busy}>{choices.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    {status==='unavailable'&&<label className={styles.label}>Pause for<select value={duration} onChange={e=>setDuration(e.target.value)} disabled={busy}><option value="hour">1 hour</option><option value="today">Rest of today</option><option value="tomorrow">24 hours</option>{!token&&<option value="manual">Until I resume</option>}</select></label>}
    <div className={styles.preferences}><label><input type="checkbox" checked={emergency} onChange={e=>setEmergency(e.target.checked)} disabled={busy}/> Accept emergency jobs</label><label><input type="checkbox" checked={planned} onChange={e=>setPlanned(e.target.checked)} disabled={busy}/> Accept planned work</label></div>
    <button type="button" className={styles.save} data-gold-action disabled={busy} onClick={()=>void save()}><ShieldCheck size={17}/>{busy?'Saving…':'Save availability'}</button><p className={styles.hint}><Clock3 size={14}/> Timed settings return to unconfirmed when they expire. Confirm again when you are ready.</p></>}
    {message&&<p className={styles.notice} data-gold-row role="status">{message}</p>}
  </section>;
}
