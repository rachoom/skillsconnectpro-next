'use client';
import {useState} from 'react';
export function CommercialPhotoControls({orgs}:{orgs:{id:string;name:string}[]}){
 const [product,setProduct]=useState('personal'),[org,setOrg]=useState(''),[question,setQuestion]=useState(''),[file,setFile]=useState<File|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:React.FormEvent){e.preventDefault();setMessage('');if(!file)return;setBusy(true);try{
  if(file.size>1000000||file.type!=='image/jpeg')throw Error('Choose a JPEG under 1 MB.');
  const photo=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
  const response=await fetch('/api/assistant/commercial-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({product,organisationId:org,question,photo})});const x=await response.json();if(!response.ok)throw Error(x.error);setMessage(x.answer);
 }catch(e){setMessage(e instanceof Error?e.message:'Image analysis failed');}finally{setBusy(false);}}
 return <form onSubmit={submit} className="space-y-3 rounded-2xl border border-amber-300/40 p-4 bg-zinc-900">
 <h2 className="font-bold text-lg text-yellow-400">Thabo · flagship image analysis</h2><p className="text-sm">Sandbox evaluation. A verified active flagship entitlement is required. Avoid photos with personal or confidential information.</p>
 <label className="block text-sm">Workspace<select className="mt-1 min-h-12 w-full rounded-xl border border-amber-400/40 bg-black p-2" value={product} onChange={e=>setProduct(e.target.value)}><option value="personal">Personal Gold</option><option value="contractor">Contractor Growth</option><option value="property">Property Gold</option></select></label>
 {product==='property'&&<label className="block text-sm">Organisation<select required className="mt-1 min-h-12 w-full rounded-xl border border-amber-400/40 bg-black p-2" value={org} onChange={e=>setOrg(e.target.value)}><option value="">Choose organisation</option>{orgs.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
 <label className="block text-sm">Photo (JPEG, under 1 MB)<input required type="file" accept="image/jpeg" className="mt-1 block max-w-full" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
 <label className="block text-sm">Question<input value={question} onChange={e=>setQuestion(e.target.value)} maxLength={500} className="mt-1 min-h-12 w-full rounded-xl border border-amber-400/40 bg-black p-2"/></label>
 <button disabled={busy} className="min-h-12 w-full rounded-xl bg-yellow-400 text-black font-bold">{busy?'Analysing…':'Analyse photo'}</button>
 {message&&<p role="status" className="whitespace-pre-wrap break-words text-sm">{message}</p>}
 </form>;
}
