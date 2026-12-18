'use client';
import {useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import s from './property.module.css';

type UnitOption={id:string;label:string;status:'vacant'|'occupied';hasActiveTenancy:boolean};
export function UnitOccupancyEditor({organisationId,units,preferredStatus}:{organisationId:string;units:UnitOption[];preferredStatus?:'vacant'|'occupied'}){
 const router=useRouter();
 const [unitId,setUnitId]=useState(''),[status,setStatus]=useState<'vacant'|'occupied'>(preferredStatus||'vacant');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const selected=units.find(u=>u.id===unitId);
 const sorted=[...units].sort((a,b)=>a.label.localeCompare(b.label,'en-ZA'));
 function choose(id:string){
  setUnitId(id);const unit=units.find(u=>u.id===id);
  setStatus(preferredStatus||unit?.status||'vacant');setError('');setMessage('');
 }
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!selected){setError('Select an existing unit.');return;}
  if(selected.hasActiveTenancy&&status==='vacant'){setError('This unit has an active tenancy. End that tenancy first.');return;}
  const label=status==='occupied'?'Occupied':'Vacant';
  if(!window.confirm('Mark '+selected.label+' as '+label+'? This changes its physical occupancy status, not any tenant or lease record.'))return;
  setBusy(true);setError('');setMessage('');
  try{
   const response=await fetch('/api/business/property',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    organisationId,action:'set_unit_occupancy',values:{unitId:selected.id,occupancyStatus:status,reason:'Unit occupancy updated to '+label}
   })});
   const payload=await response.json();
   if(!response.ok)throw new Error(payload.error||'Could not update this unit.');
   setMessage(selected.label+' is now '+label+'. The unit lists and dashboard will update.');
   router.refresh();
  }catch(e){setError(e instanceof Error?e.message:'Please try again.');}
  finally{setBusy(false);}
 }
 return <form id="pm-form-occupancy" tabIndex={-1} data-property-scroll-target className={s.form} onSubmit={save}>
  <h2>Update unit occupancy</h2>
  <p className={s.fine}>Choose any unit you have already added, then update its status. You can do this from All, Vacant or Occupied Units.</p>
  <label>Existing rental unit
   <select name="unitId" value={unitId} onChange={e=>choose(e.target.value)} required>
    <option value="">Select a flat or unit</option>
    {sorted.map(u=><option key={u.id} value={u.id}>{u.label} · {u.status==='occupied'?'Occupied':'Vacant'}</option>)}
   </select>
  </label>
  {selected&&<p className={s.fine} aria-live="polite">Current status: <strong>{selected.status==='occupied'?'Occupied':'Vacant'}</strong>{selected.hasActiveTenancy?' · Active tenancy registered':''}</p>}
  <label>Change status to
   <select name="occupancyStatus" value={status} onChange={e=>setStatus(e.target.value as 'vacant'|'occupied')} disabled={!selected} required>
    <option value="vacant" disabled={selected?.hasActiveTenancy}>Vacant</option>
    <option value="occupied">Occupied</option>
   </select>
  </label>
  {selected?.hasActiveTenancy&&<p className={s.fine}>This flat has an active tenancy. To mark it vacant, first end the tenancy under Leases &amp; occupancy.</p>}
  <p className={s.fine}>Changing status does not create or close a lease, register a tenant, or generate rent.</p>
  {message&&<p role="status" className={s.notice}>{message}</p>}
  {error&&<p role="alert" className={s.notice}>{error}</p>}
  <button className={s.primary} disabled={busy||!selected||selected.hasActiveTenancy&&status==='vacant'}>{busy?'Updating…':'Update occupancy'}</button>
 </form>;
}
