'use client';
import {useEffect,useState} from 'react';
const labels={gross_collected:'Collected eligible revenue before deductions',fees:'Payment processing fees',refunds:'Refunds and reversals',taxes:'Taxes owed',outstanding_obligations:'Undelivered service commitments',founding_capital:'New founding capital (not revenue)',supplier_ai:'Actual AI supplier invoice',other_costs:'Other recorded operating costs'} as const;
type Month={month:string;reference:string;recordedAt:string;net:number;eligible:number;normalCents:number;reserveCents:number;contributionAfterRecordedCosts:number;availableAfterObligations:number;aiVariance:number|null;founding_capital:number;supplier_ai:number};
type Result={months:Month[];cumulative:number;goalCents:number;goalDate:string};
const r=(n:number)=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(n/100);
export function CommercialFinancePanel(){
 const [data,setData]=useState<Result|null>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[rev,setRev]=useState(0);
 useEffect(()=>{const ac=new AbortController();fetch('/api/provider-admin/commercial-finances',{signal:ac.signal,cache:'no-store'}).then(async x=>{const d=await x.json();if(!x.ok)throw Error(d.error);if(!ac.signal.aborted){setData(d);setError('');}}).catch(e=>{if(!ac.signal.aborted)setError(e.message);});return()=>ac.abort();},[rev]);
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setMessage('');const form=e.currentTarget;const fd=new FormData(form);const body={...Object.fromEntries(fd),month:String(fd.get('month'))+'-01',confirmed:fd.get('confirmed')==='on'};try{const res=await fetch('/api/provider-admin/commercial-finances',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const x=await res.json();if(!res.ok)throw Error(x.error);setMessage('Statement confirmation recorded.');form.reset();setRev(n=>n+1);}catch(e){setMessage(e instanceof Error?e.message:'Could not record statement');}finally{setBusy(false);}}
 return <section className="space-y-4 rounded-2xl border border-amber-400/30 bg-zinc-950 p-4 text-zinc-100">
 <h3 className="text-lg font-black text-amber-300">Commercial financial intelligence</h3>
 {error?<p role="alert" className="text-red-300">{error}</p>:!data?<p>Loading statements…</p>:<>
 <div className="rounded-xl border border-amber-400/40 bg-black p-4"><h4 className="text-sm">R1 million target · 15 June 2027</h4><strong className="text-2xl text-amber-300">{data.months.length?r(data.cumulative):'No confirmed statements'}</strong><progress className="mt-2 w-full accent-amber-400" value={Math.max(0,Math.min(data.goalCents,data.cumulative))} max={data.goalCents} aria-label="Confirmed net receipts against revenue target"/><p className="text-xs text-zinc-300">Net receipts from {data.months.length} confirmed monthly records only. Missing months are not counted. Founding capital is excluded.</p></div>
 {data.months.map(m=><details key={m.month} className="rounded-xl border border-white/15 p-3"><summary className="cursor-pointer font-bold">{m.month.slice(0,7)} · {r(m.net)} net collected</summary><div className="mt-3 grid grid-cols-2 gap-3">{([['Eligible AI funding',m.eligible],['Normal AI allocation (20%)',m.normalCents],['Protected AI reserve (10%)',m.reserveCents],['Founding capital',m.founding_capital],['Supplier AI invoice',m.supplier_ai],['Contribution after recorded costs',m.contributionAfterRecordedCosts],['Available after obligations',m.availableAfterObligations]] as const).map(([label,n])=><div key={label}><p className="text-xs text-zinc-300">{label}</p><strong>{r(n)}</strong></div>)}</div><p className="mt-3 text-sm">AI invoice minus ledger estimate: {m.aiVariance===null?'Ledger unavailable':r(m.aiVariance)}</p><p className="text-xs text-zinc-400 break-words">Statement: {m.reference}. Calculated allocations are not permission to increase the platform budget.</p></details>)}
 <details className="rounded-xl border border-white/15 p-3"><summary className="cursor-pointer font-bold text-amber-300">Record a reconciled monthly statement</summary>
 <form className="mt-3 space-y-3" onSubmit={submit}>
 <p className="text-sm text-zinc-300">Only use independently confirmed processor, bank and supplier figures. Submit a new confirmation to correct a month; earlier entries remain in the audit history.</p>
 <label className="block text-sm">Month<input name="month" type="month" required className="mt-1 min-h-12 w-full rounded-xl border border-amber-400/30 bg-black p-3"/></label>
 <label className="block text-sm">Statement references (no account numbers or secrets)<input name="reference" required minLength={3} maxLength={300} className="mt-1 min-h-12 w-full rounded-xl border border-amber-400/30 bg-black p-3"/></label>
 {Object.entries(labels).map(([key,label])=><label key={key} className="block text-sm">{label} (ZAR)<input name={key} inputMode="decimal" required className="mt-1 min-h-12 w-full rounded-xl border border-amber-400/30 bg-black p-3" placeholder="0.00"/></label>)}
 <label className="flex gap-2 text-sm"><input type="checkbox" name="confirmed" required/> I checked these figures against the relevant statements.</label>
 <button disabled={busy} className="min-h-12 w-full rounded-xl bg-yellow-400 text-black font-bold">{busy?'Recording…':'Save confirmation'}</button>
 {message&&<p role="status" className="text-sm text-amber-200">{message}</p>}
 </form></details>
 </>}
 </section>;
}
