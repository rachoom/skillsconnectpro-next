'use client';
import {useState} from 'react';
export function CommercialSubscriptionControls({plan,reference,orgs=[]}:{plan?:string;reference?:string;orgs?:{id:string;name:string}[]}){
 const [org,setOrg]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function act(){setBusy(true);setError('');try{
  const res=await fetch('/api/payments/payfast/'+(reference?'commercial-cancel':'commercial-checkout'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(reference?{reference}:{plan,organisationId:org})});
  const x=await res.json();if(!res.ok)throw Error(x.error);
  if(reference){window.location.reload();return;}
  if(new URL(x.paymentUrl).hostname!=='sandbox.payfast.co.za')throw Error('Only sandbox checkout is allowed.');
  const form=document.createElement('form');form.method='POST';form.action=x.paymentUrl;
  for(const [name,value] of Object.entries(x.fields)){const inp=document.createElement('input');inp.type='hidden';inp.name=name;inp.value=String(value);form.append(inp);}
  document.body.append(form);form.submit();
 }catch(e){setError(e instanceof Error?e.message:'Request unavailable');}finally{setBusy(false);}}
 const property=plan?.startsWith('property_');
 return <div className="mt-3 space-y-2">{property&&<label className="block text-sm">Property organisation<select className="mt-1 min-h-12 w-full rounded-xl bg-black border border-amber-400/40 px-3" value={org} onChange={e=>setOrg(e.target.value)}><option value="">Select organisation</option>{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
 <button type="button" disabled={busy||Boolean(property&&!org)} onClick={act} className="w-full min-h-12 rounded-xl bg-yellow-400 text-black font-bold disabled:opacity-50">{busy?'Processing…':reference?'Cancel future sandbox renewals':'Test subscription checkout'}</button>
 {error&&<p role="alert" className="text-red-300 text-sm">{error}</p>}</div>;
}
