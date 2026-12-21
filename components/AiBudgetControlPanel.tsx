'use client';
import {useEffect,useState} from 'react';
import {Bell,ShieldCheck} from 'lucide-react';
type Budget={month:string;budget:number;ceiling:number;settled:number;reserved:number;used:number;remaining:number;overage:number;threshold:number;alerts:{threshold:number;created_at:string;spent_cents:number;budget_cents:number}[];requests:{id:string;requested_cents:number;reason:string;status:string;created_at:string}[]};
const rand=(c:number)=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(c/100);
export function AiBudgetControlPanel(){
 const [data,setData]=useState<Budget|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[amount,setAmount]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[rev,setRev]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  const load=async()=>{try{const r=await fetch('/api/provider-admin/ai-budget',{cache:'no-store',signal:c.signal});const v=await r.json();if(!r.ok)throw Error(v.error);if(!c.signal.aborted){setData(v);setError('');}}catch(e){if(!c.signal.aborted){setError(e instanceof Error?e.message:'Budget records unavailable');setData(null);}}};
  void load();const timer=setInterval(load,30000);return()=>{c.abort();clearInterval(timer);};
 },[rev]);
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setNotice('');try{const r=await fetch('/api/provider-admin/ai-budget',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestedBudget:amount,reason})});const v=await r.json();if(!r.ok)throw Error(v.error);setNotice(v.message);setAmount('');setReason('');setRev(n=>n+1);}catch(e){setNotice(e instanceof Error?e.message:'Unable to request increase.');}finally{setBusy(false);}}
 return <section className="space-y-4 rounded-2xl border border-amber-400/40 bg-zinc-950 p-4 text-zinc-100">
  <h3 className="flex items-center gap-2 text-lg font-black text-amber-300"><Bell size={20}/> AI budget control</h3>
  {error?<p role="alert" className="text-red-300">{error}</p>:!data?<p>Checking budget…</p>:<>
   <div className={data.threshold>=90?'rounded-xl border border-red-400/50 bg-red-950/60 p-3':data.threshold?'rounded-xl border border-amber-400 bg-amber-950/50 p-3':'rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3'} role="status" aria-live="polite">
    <strong>{data.threshold>=100?'Budget exhausted — new AI requests are blocked':data.threshold>=90?'Budget critical — 90% reached':data.threshold>=80?'Budget warning — 80% reached':'Budget within limit'}</strong>
    <p className="mt-1 text-sm">{rand(data.used)} committed / {rand(data.budget)} · {rand(data.remaining)} available</p>
    {data.overage>0&&<p className="mt-1 text-red-200">Reported overage: {rand(data.overage)}. Review supplier invoice before raising limits.</p>}
   </div>
   <div className="grid grid-cols-2 gap-3"><div><p className="text-xs text-zinc-300">Estimated settled</p><strong>{rand(data.settled)}</strong></div><div><p className="text-xs text-zinc-300">In-flight reservations</p><strong>{rand(data.reserved)}</strong></div></div>
   <p className="text-sm flex gap-2"><ShieldCheck size={18} className="shrink-0 text-amber-300"/> Hard platform ceiling: {rand(data.ceiling)}. A request does not change the limit.</p>
   {data.alerts.length>0&&<div><h4 className="font-bold">This month’s notifications</h4>{data.alerts.map(a=><p key={a.threshold} className="mt-1 text-sm">{a.threshold}% threshold · {rand(a.spent_cents)} · {new Date(a.created_at).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'})}</p>)}</div>}
   {data.requests.map(r=><div key={r.id} className="rounded-xl border border-white/15 p-3"><strong>{rand(r.requested_cents)} · {r.status}</strong><p className="text-sm break-words">{r.reason}</p></div>)}
   {!data.requests.some(r=>r.status==='pending')&&<form onSubmit={submit} className="space-y-3">
    <h4 className="font-bold">Request a budget increase</h4>
    <label className="block text-sm">Proposed monthly budget (ZAR)<input className="mt-1 min-h-12 w-full rounded-xl border border-amber-400/35 bg-black p-3" required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="750.00"/></label>
    <label className="block text-sm">Reason<textarea required minLength={5} maxLength={500} className="mt-1 w-full rounded-xl border border-amber-400/35 bg-black p-3" value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <button disabled={busy} className="min-h-12 w-full rounded-xl bg-yellow-400 px-4 font-bold text-black">{busy?'Submitting…':'Submit for review'}</button>
   </form>}
   {notice&&<p role="status" className="text-sm text-amber-200">{notice}</p>}
   <p className="text-xs text-zinc-400">In-app notifications update every 30 seconds while this page is open. Estimated costs are not supplier invoices.</p>
  </>}
 </section>;
}
