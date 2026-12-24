'use client';
import {useEffect,useState} from 'react';
type Contractor={id:string;name:string;trade?:string|null;location?:string|null};
export function MaintenanceContractorPicker({organisationId,selectionRequired=false}:{organisationId:string;selectionRequired?:boolean}){
 const [source,setSource]=useState<'none'|'own'|'scp'>('none'),[search,setSearch]=useState(''),[selected,setSelected]=useState(''),[options,setOptions]=useState<Contractor[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(source==='none')return;
  const controller=new AbortController();setLoading(true);setError('');setOptions([]);setSelected('');
  const timer=setTimeout(async()=>{
   try{
    const params=new URLSearchParams({org:organisationId,source,q:source==='scp'?search.trim():''});
    const r=await fetch('/api/business/request-contractors?'+params,{signal:controller.signal,cache:'no-store'});
    const body=await r.json();if(!r.ok)throw Error(body.error||'Contractors unavailable.');
    if(!controller.signal.aborted)setOptions(body.contractors||[]);
   }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Contractors unavailable.');}
   finally{if(!controller.signal.aborted)setLoading(false);}
  },source==='scp'?250:0);
  return()=>{clearTimeout(timer);controller.abort();};
 },[organisationId,source,search]);
 return <fieldset style={{minWidth:0,border:'1px solid var(--gold-border, #8a783c)',borderRadius:16,padding:'14px',display:'grid',gap:12,margin:0}}>
  <legend style={{padding:'0 7px',fontWeight:700}}>Contractor {selectionRequired?'':'(optional)'}</legend>
  <label>Contractor source<select name="contractorSource" required={selectionRequired} value={selectionRequired&&source==='none'?'':source} onChange={e=>{setSource((e.target.value||'none') as typeof source);setSearch('');setSelected('');setOptions([]);setError('');}}><option value={selectionRequired?'':'none'}>{selectionRequired?'Choose a source':'Assign later'}</option><option value="own">My contractors</option><option value="scp">SCP provider network</option></select></label>
  {source==='scp'&&<label>Find an SCP provider<input type="search" value={search} onChange={e=>{setSearch(e.target.value);setSelected('');setOptions([]);}} maxLength={80} placeholder="Name, trade or area"/></label>}
  {source!=='none'&&<><label>{source==='own'?'Select your contractor':'Select an SCP provider'}<select name={source==='own'?'ownContractorId':'scpProviderId'} required value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{loading?'Loading contractors…':'Choose a contractor'}</option>{options.map(c=><option key={c.id} value={c.id}>{[c.name,c.trade,c.location].filter(Boolean).join(' · ')}</option>)}</select></label>{error?<p role="alert">{error}</p>:!loading&&!options.length?<p role="status">{source==='own'?'No private contractors found. You can assign later.':'No matching approved providers. Try a different name or trade.'}</p>:null}</>}
  <p style={{fontSize:'.875rem',opacity:.83,margin:0}}>Saving a contractor choice does not send a message or confirm a visit.</p>
 </fieldset>;
}
