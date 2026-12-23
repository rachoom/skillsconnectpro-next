'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useState,type FormEvent} from 'react';
import {exchangeAction} from './action';

export type ExchangeItem={
  id:string;organisation:string;provider:string;scope:string;status:string;
  quoteId:string|null;quoteNumber:string|null;offerId:string|null;terms:string|null;
  materials:number;labour:number;travel:number;total:number;
  confirmedVisit:string|null;jobId:string|null;jobStatus:string|null;invoiceNumber:string|null;invoiceDate:string|null;
  due:string|null;invoiceTerms:string|null;canSendInvoice:boolean;
};
type Target={id:string;provider:number;name:string};
const field='block w-full min-w-0 rounded-lg border border-amber-300/40 bg-black p-3 text-base text-white';
const actionStyle='inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300/70 px-4 py-2 font-semibold text-amber-100 disabled:opacity-60';
const money=(value:number)=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(value/100);
const labels={invite:'Request quotation',offer:'Submit quotation',decline:'Decline request',invoice:'Send invoice for review',review:'Record reviewed invoice'};
type Action=keyof typeof labels;

function ExchangeForm({kind,id,recipient,provider,total}:{kind:Action;id:string;recipient:string;provider?:number;total?:number}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [sum,setSum]=useState(0);
  async function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const form=new FormData(event.currentTarget);
    const amount=kind==='offer'?sum:total;
    const prompt=labels[kind]+' · '+recipient+(amount?' · '+money(amount):'')+'?';
    if(!window.confirm(prompt+' This updates SCP records only. No money will move.'))return;
    form.set('confirm','yes');
    setBusy(true);setMessage('');
    try{
      const result=await exchangeAction(form);
      if(result.error)setMessage(result.error);
      else{setMessage('Saved in SCP.');router.refresh();}
    }catch{setMessage('Unable to confirm. Check the latest status before retrying.');}
    finally{setBusy(false);}
  }
  return <form onSubmit={send} className="mt-3 grid min-w-0 gap-3" onChange={e=>{
    if(kind==='offer'){
      const values=new FormData(e.currentTarget);
      setSum(['materials','labour','travel'].reduce((s,k)=>s+Math.round(Number(values.get(k))*100),0));
    }
  }}>
    <input type="hidden" name="action" value={kind}/><input type="hidden" name="id" value={id}/>
    {kind==='invite'&&<>
      <input type="hidden" name="provider" value={provider}/>
      <label>Scope for {recipient}<textarea name="scope" required minLength={5} maxLength={600} rows={3} className={field} placeholder="Describe the work and area without personal details"/></label>
      <p className="text-sm">Only your organisation name and this scope will be shared in Business Tools. Leave out tenant names, contact details and access codes.</p>
    </>}
    {kind==='offer'&&<>
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        {['materials','labour','travel'].map(k=><label className="min-w-0 capitalize" key={k}>{k} (R)
          <input name={k} type="number" inputMode="decimal" defaultValue="0.00" min="0" max="999999999.99" step="0.01" required className={field}/>
        </label>)}
      </div>
      <label>Terms and exclusions<textarea name="terms" maxLength={2000} className={field}/></label>
      <strong>Total {money(sum)}</strong>
      <small>This saves {recipient} as a customer and finalises the itemised quote. Check the amounts before submitting.</small>
    </>}
    {kind==='invoice'&&<small>Share the invoice number, dates, terms and approved amount with {recipient}. No payment details are shared.</small>}
    {kind==='review'&&<small>Record the invoice total only. Confirm completion and record payments separately.</small>}
    <button className={actionStyle} disabled={busy}>{busy?'Saving…':labels[kind]}</button>
    {message&&<p role="status">{message}</p>}
  </form>;
}

export function Exchange({items,target,providerView=false,review=false,unavailable=false}:{
  items:ExchangeItem[];target?:Target;providerView?:boolean;review?:boolean;unavailable?:boolean
}){
  const router=useRouter();
  if(!target&&!items.length&&!unavailable&&!providerView)return null;
  return <section id="linked-quotations" className="my-5 min-w-0 scroll-mt-8 rounded-2xl border border-amber-300/40 bg-[#141310] p-4 text-[#fff4df] sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">{providerView?'Quotation inbox':'Provider quotations'}</h2>
      <button className={actionStyle} onClick={()=>router.refresh()}>Refresh</button>
    </div>
    {unavailable?<p role="status">Linked quotations are temporarily unavailable. Check again before recording a separate quote.</p>:<>
      <p className="mt-2 text-sm">These updates appear inside SCP. No WhatsApp or email is sent. Scheduling is separate.</p>
      {providerView&&!items.length&&<p className="mt-2">New quotation requests will appear here.</p>}
      {target&&!items.some(x=>['requested','submitted','approved','invoice submitted','reviewed'].includes(x.status))&&
        <ExchangeForm kind="invite" id={target.id} provider={target.provider} recipient={target.name}/>}
      {items.map(x=><article key={x.id} className="mt-4 min-w-0 space-y-2 rounded-xl border border-amber-200/25 bg-black/40 p-4 [overflow-wrap:anywhere]">
        <h3 className="font-bold">{providerView?x.organisation:x.provider} · {x.status.replaceAll('_',' ')}</h3>
        <p className="whitespace-pre-wrap">{x.scope}</p>
        {x.quoteNumber&&<>
          <p>Quotation {x.quoteNumber} · <strong>{money(x.total)}</strong></p>
          <p className="text-sm">Materials {money(x.materials)} · Labour {money(x.labour)} · Travel {money(x.travel)}</p>
          {x.terms&&<p className="whitespace-pre-wrap text-sm">Quote terms — {x.terms}</p>}
          {providerView&&<Link className={actionStyle} href={'/artisan-business/tools/quote/'+x.quoteId}>View quotation</Link>}
        </>}
        {x.confirmedVisit&&<p>Latest confirmed visit · {x.confirmedVisit} (South Africa)</p>}
        {x.jobStatus&&<p>Provider job · {x.jobStatus.replaceAll('_',' ')}</p>}
        {x.invoiceNumber&&<><p>Invoice {x.invoiceNumber} · {money(x.total)} · Issued {x.invoiceDate}{x.due?' · Due '+x.due:''}</p>
          {x.invoiceTerms&&<p>Invoice terms — {x.invoiceTerms}</p>}</>}
        {providerView&&x.status==='requested'&&<>
          <ExchangeForm kind="offer" id={x.id} recipient={x.organisation}/>
          <ExchangeForm kind="decline" id={x.id} recipient={x.organisation}/>
        </>}
        {providerView&&x.status==='approved'&&<>
          {x.canSendInvoice?<ExchangeForm kind="invoice" id={x.id} recipient={x.organisation} total={x.total}/>:
            x.jobStatus==='completed'?<Link className={actionStyle} href={'/artisan-business/tools/job/'+x.jobId+'/invoice'}>Prepare invoice</Link>:
            <Link className={actionStyle} href={'/artisan-business/tools?find='+encodeURIComponent(x.quoteNumber||'')+(x.jobId?'#jobs':'#quotes')}>{x.jobId?'Open job':'Create approved job'}</Link>}
        </>}
        {!providerView&&x.status==='approved'&&<p>After completing the work, the provider must send an invoice through Business Tools. Review the invoice before closing this repair.</p>}
        {!providerView&&x.status==='invoice submitted'&&<p>The owner or finance team must review this invoice before closing the repair.</p>}
        {!providerView&&review&&x.status==='invoice submitted'&&<ExchangeForm kind="review" id={x.id} recipient={x.provider} total={x.total}/>}
        {!providerView&&x.status==='submitted'&&<p className="text-sm">Use the matching quotation below to approve, reject or request a revision.</p>}
      </article>)}
    </>}
  </section>;
}
