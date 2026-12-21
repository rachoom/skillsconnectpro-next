'use client';

import { useState } from 'react';
import {Users, FileText, CalendarCheck, Receipt} from 'lucide-react';
import '../artisan-business/tools/suite.css';

type Customer = { id: string; name: string; phone: string; email: string; address: string };
type Quote = { id: string; customer_id: string; title: string; status: string; total_cents: number; created_at: string; description?: string; materials_cents?: number; labour_cents?: number; travel_cents?: number };
type Job = { id: string; quote_id: string; status: string; scheduled_for: string | null };
type Invoice = { id: string; job_id: string; invoice_number: string; amount_cents: number; paid_cents: number; due_on: string | null };

const notices: Record<string, string> = {
  'customer-added': 'Customer saved.',
  'quote-added': 'Quotation saved.',
  'job-added': 'Customer acceptance recorded and job created.',
  'job-finished': 'Job marked complete.',
  'invoice-added': 'Invoice created.',
  'payment-added': 'Payment recorded. This is a manual record, not a verified online payment.',
  'invalid-input': 'Please check the details and try again.',
  'save-failed': 'Unable to save. Please try again; no payment was charged.',
  'not-available': 'Record unavailable or no longer eligible for this action.',
  'amount-too-high': 'The amount exceeds the outstanding invoice balance.',
};
const card = 'min-w-0 rounded-2xl border border-amber-300/20 bg-[#171614] p-4 sm:p-6 shadow-lg';
const input = 'w-full min-w-0 rounded-xl border border-white/15 bg-[#0c0c0c] px-3 py-3 text-base text-[#f7f1e4] outline-none focus:border-amber-300';
const label = 'block text-sm font-medium text-[#eee5cf]';
const button = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-[#ffe14b] px-4 py-2 font-bold text-[#171305] hover:bg-[#ffec8b]';
const secondary = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300/50 px-3 py-2 text-sm text-amber-200 hover:bg-amber-300/10';
const date = () => new Date().toISOString().slice(0, 10);
const money = (cents: number | string) => new Intl.NumberFormat('en-ZA', {style:'currency',currency:'ZAR'}).format(Number(cents || 0) / 100);

function Field({name,children,required=true,type='text',placeholder='',min,max,step,defaultValue}: {
  name: string; children: React.ReactNode; required?: boolean; type?: string; placeholder?: string;
  min?: string; max?: string; step?: string; defaultValue?: string;
}) {
  return <label className={label}>{children}
    <input className={input + ' mt-1'} name={name} type={type} required={required} placeholder={placeholder}
      min={min} max={max} step={step} defaultValue={defaultValue} />
  </label>;
}
function MoneyField({name,caption}: {name:string;caption:string}) {
  return <Field name={name} type="number" min="0" max="999999999.99" step="0.01" defaultValue="0.00">{caption} (R)</Field>;
}
function Empty({text}: {text:string}) {
  return <p className="rounded-xl border border-dashed border-white/15 px-4 py-5 text-sm text-[#bdb5a8]">{text}</p>;
}


type Data = {customers: Customer[]; quotes: Quote[]; jobs: Job[]; invoices: Invoice[]};
type Doc = {kind: 'quote'|'invoice'; id: string};
const initial: Data = {
  customers: [
    {id:'c1',name:'Example Homeowner',phone:'',email:'',address:'Example home, Ekurhuleni'},
    {id:'c2',name:'Example Property Services',phone:'',email:'',address:'Example apartment, Benoni'},
    {id:'c3',name:'Example Business',phone:'',email:'',address:'Example shop, Brakpan'}
  ],
  quotes: [
    {id:'q1',customer_id:'c1',title:'Replace kitchen tap',description:'Supply and install a replacement tap; check for leaks.',materials_cents:45000,labour_cents:35000,travel_cents:5000,total_cents:85000,status:'draft',created_at:'2026-12-21'},
    {id:'q2',customer_id:'c2',title:'Interior painting',description:'Prepare and paint two rooms.',materials_cents:120000,labour_cents:150000,travel_cents:15000,total_cents:285000,status:'accepted',created_at:'2026-12-20'},
    {id:'q3',customer_id:'c3',title:'Electrical maintenance',description:'Diagnose and repair a faulty light circuit.',materials_cents:40000,labour_cents:75000,travel_cents:10000,total_cents:125000,status:'accepted',created_at:'2026-12-19'}
  ],
  jobs: [
    {id:'j2',quote_id:'q2',status:'planned',scheduled_for:'2026-12-23'},
    {id:'j3',quote_id:'q3',status:'completed',scheduled_for:'2026-12-20'}
  ],
  invoices: [{id:'i3',job_id:'j3',invoice_number:'DEMO-0001',amount_cents:125000,paid_cents:50000,due_on:'2026-12-28'}]
};
const field = (f: FormData, name: string) => String(f.get(name) ?? '').trim();
function cents(v:string) {
  if (!/^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$/.test(v)) return null;
  const [rand, cent=''] = v.split('.');
  const n=Number(rand)*100+Number(cent.padEnd(2,'0'));
  return Number.isSafeInteger(n) ? n : null;
}
const uid = () => crypto.randomUUID();

export default function ProviderBusinessDemo() {
  const [data,setData] = useState<Data>(initial);
  const [notice,setNotice] = useState('');
  const [doc,setDoc] = useState<Doc|null>(null);
  const {customers,quotes,jobs,invoices}=data;
  const summary={customer_count:customers.length,quote_count:quotes.length,job_count:jobs.length,outstanding_cents:invoices.reduce((n,i)=>n+i.amount_cents-i.paid_cents,0)};
  const customerName = new Map(customers.map(c => [c.id,c.name]));
  const quoteById = new Map(quotes.map(q => [q.id,q]));
  const invoiceByJob = new Map(invoices.map(i => [i.job_id,i]));
  const jobByQuote = new Map(jobs.map(j => [j.quote_id,j]));

  function addProviderCustomer(f:FormData) {
    const name=field(f,'name');
    if(name.length<2 || name.length>140) {setNotice('invalid-input');return;}
    const c={id:uid(),name,phone:field(f,'phone'),email:field(f,'email'),address:field(f,'address')};
    setData(d=>({...d,customers:[c,...d.customers]}));setNotice('customer-added');
  }
  function addProviderQuote(f:FormData) {
    const customer_id=field(f,'customer_id'),title=field(f,'title'),description=field(f,'description');
    const materials_cents=cents(field(f,'materials')),labour_cents=cents(field(f,'labour')),travel_cents=cents(field(f,'travel'));
    if(!customers.some(c=>c.id===customer_id)||title.length<3||title.length>160||materials_cents===null||labour_cents===null||travel_cents===null){setNotice('invalid-input');return;}
    const total_cents=materials_cents+labour_cents+travel_cents;
    if(total_cents<=0||total_cents>100000000000){setNotice('invalid-input');return;}
    const q={id:uid(),customer_id,title,description,materials_cents,labour_cents,travel_cents,total_cents,status:'draft',created_at:date()};
    setData(d=>({...d,quotes:[q,...d.quotes]}));setNotice('quote-added');
  }
  function acceptProviderQuote(f:FormData) {
    const id=field(f,'quote_id'),scheduled_for=field(f,'scheduled_for')||null;
    const newJob={id:uid(),quote_id:id,status:'planned',scheduled_for};
    if(!quotes.some(q=>q.id===id&&q.status!=='declined')){setNotice('not-available');return;}
    setData(d=>d.jobs.some(j=>j.quote_id===id)?d:{...d,quotes:d.quotes.map(q=>q.id===id?{...q,status:'accepted'}:q),jobs:[newJob,...d.jobs]});
    setNotice('job-added');
  }
  function completeProviderJob(f:FormData) {
    const id=field(f,'job_id');
    if(!jobs.some(j=>j.id===id)){setNotice('not-available');return;}
    setData(d=>({...d,jobs:d.jobs.map(j=>j.id===id?{...j,status:'completed'}:j)}));setNotice('job-finished');
  }
  function issueProviderInvoice(f:FormData) {
    const job_id=field(f,'job_id'),due_on=field(f,'due_on')||null;
    const job=jobs.find(j=>j.id===job_id&&j.status==='completed'),quote=job&&quoteById.get(job.quote_id);
    if(!quote){setNotice('not-available');return;}
    const id=uid();
    const invoice={id,job_id,due_on,invoice_number:'DEMO-'+id.slice(0,8).toUpperCase(),amount_cents:quote.total_cents,paid_cents:0};
    setData(d=>d.invoices.some(i=>i.job_id===job_id)?d:{...d,invoices:[invoice,...d.invoices]});setNotice('invoice-added');
  }
  function recordProviderPayment(f:FormData) {
    const id=field(f,'invoice_id'),amount=cents(field(f,'amount'));
    const invoice=invoices.find(i=>i.id===id);
    if(!invoice||amount===null||amount<=0){setNotice('invalid-input');return;}
    if(amount>invoice.amount_cents-invoice.paid_cents){setNotice('amount-too-high');return;}
    setData(d=>({...d,invoices:d.invoices.map(i=>i.id===id&&amount<=i.amount_cents-i.paid_cents?{...i,paid_cents:i.paid_cents+amount}:i)}));setNotice('payment-added');
  }
  function reset() {setData(initial);setNotice('');setDoc(null);}
  if(doc) {
    const invoice=doc.kind==='invoice'?invoices.find(i=>i.id===doc.id):undefined;
    const quote=doc.kind==='quote'?quotes.find(q=>q.id===doc.id):quotes.find(q=>q.id===jobs.find(j=>j.id===invoice?.job_id)?.quote_id);
    const customer=customers.find(c=>c.id===quote?.customer_id);
    return <main className="min-h-screen bg-[#101010] p-4 text-[#1b1b1b] print:bg-white print:p-0" data-provider-document data-workspace-shell data-workspace-content>
      <div className="mx-auto max-w-3xl space-y-4">
        <nav className="flex flex-wrap justify-between gap-3 print:hidden">
          <button className={secondary} onClick={()=>setDoc(null)}>← Back to preview</button><button className={button} onClick={()=>window.print()}>Print / save PDF</button>
        </nav>
        <article className="rounded-2xl bg-white p-6 sm:p-10 print:rounded-none print:p-4">
          <header className="border-b-4 border-[#eac035] pb-6">
            <p className="text-sm font-extrabold uppercase tracking-wider text-[#88661c]">Skills Connect Pro · Demo document</p>
            <h1 className="mt-2 text-3xl font-black">{doc.kind==='quote'?'QUOTATION':'INVOICE'}</h1>
            <p className="mt-2 font-bold">Example Service Provider</p>
            <p className="text-sm">{invoice?.invoice_number||'DEMO QUOTATION'}</p>
          </header>
          <section className="mt-6"><p className="text-xs font-bold uppercase text-[#846514]">Prepared for</p><h2 className="mt-1 text-xl font-bold">{customer?.name}</h2><p className="text-sm">{customer?.address}</p></section>
          <section className="mt-8"><h2 className="text-xl font-bold">{quote?.title}</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{quote?.description}</p></section>
          <table className="mt-8 w-full border-collapse text-sm"><tbody>
            {doc.kind==='quote'&&[['Materials',quote?.materials_cents],['Labour',quote?.labour_cents],['Transport',quote?.travel_cents]].map(([label,amount])=><tr className="border-b border-[#ddd]" key={String(label)}><td className="py-3">{label}</td><td className="py-3 text-right">{money(Number(amount||0))}</td></tr>)}
            <tr className="font-bold border-b border-[#ddd]"><td className="py-3">Total</td><td className="py-3 text-right">{money(invoice?.amount_cents??quote?.total_cents??0)}</td></tr>
            {invoice&&<><tr><td className="py-3">Payment recorded</td><td className="py-3 text-right">{money(invoice.paid_cents)}</td></tr><tr className="font-extrabold"><td className="py-4">Outstanding</td><td className="py-4 text-right text-xl">{money(invoice.amount_cents-invoice.paid_cents)}</td></tr></>}
          </tbody></table>
          <p className="mt-8 border-t pt-4 text-xs text-[#555]">DEMO ONLY — not a valid commercial quotation, invoice or receipt. No payment was processed.</p>
        </article>
      </div>
    </main>;
  }
  return <main className="min-h-screen bg-[#0b0b0b] px-4 py-6 text-[#f5efe0] sm:px-6" data-provider-suite data-workspace-shell data-workspace-content>
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="rounded-2xl border border-amber-300/25 bg-gradient-to-br from-[#252015] to-[#11110f] px-4 py-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3"><span className="rounded-lg bg-amber-300 px-3 py-1 text-xs font-bold text-black">INTERACTIVE PREVIEW</span><button className={secondary} onClick={reset}>Reset demo</button></div>
        <p className="mt-5 text-xs font-extrabold uppercase tracking-[.2em] text-amber-300">SCP · Provider Business Suite</p>
        <h1 className="mt-2 text-2xl font-black tracking-tight text-[#fff2d2] sm:text-4xl">Run your service business</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#d8cdb7]">Manage your own customers, quotations, jobs and invoices — including work outside the SCP marketplace.</p>
        <p className="mt-3 text-xs text-[#c4b79d]">All information is fictional and changes stay in this browser tab until you refresh. Demo changes never touch the database, send WhatsApp messages or move money. Use example details only.</p>
      </header>

      {notice && notices[notice] && <p role="status" className="rounded-xl border border-amber-300/50 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">{notice==='payment-added'?'Demo payment recorded. No funds moved.':notices[notice]}</p>}
      <>
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Business summary">
          {[['Customers', String(summary.customer_count)], ['Quotations', String(summary.quote_count)], ['Jobs', String(summary.job_count)], ['Outstanding', money(summary.outstanding_cents)]].map(([title,value])=>
            <div key={title} className="rounded-xl border border-amber-300/20 bg-[#191714] p-4"><p className="text-xs text-[#d5c9b3]">{title}</p><strong className="mt-1 block break-words text-xl text-amber-200">{value}</strong></div>
          )}
        </section>

        <p className="text-xs text-[#c4b79d]">Try accepting the sample quotation, completing a job, issuing an invoice and recording a payment. You can also add your own fictional customer.</p>
        <nav aria-label="Business tools" className="provider-tool-nav">
          {[{id:'customers',label:'Customers',Icon:Users},{id:'quotes',label:'Quotations',Icon:FileText},{id:'jobs',label:'Jobs',Icon:CalendarCheck},{id:'invoices',label:'Invoices & payments',Icon:Receipt}].map(({id,label,Icon})=><a key={id} data-tool-link href={'#'+id}><Icon size={20} aria-hidden="true"/><span>{label}</span></a>)}
        </nav>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <section className={card} id="customers">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Step 1</p>
            <h2 className="mt-1 text-xl font-bold">Your customers</h2>
            <p className="mb-4 mt-2 text-sm text-[#c7bba7]">Add an example customer from your own business network or a referral.</p>
            <form action={addProviderCustomer} className="space-y-3">
              <Field name="name" placeholder="Customer or company name">Customer name</Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field name="phone" required={false} type="tel" placeholder="Optional">Phone number</Field>
                <Field name="email" required={false} type="email" placeholder="Optional">Email</Field>
              </div>
              <Field name="address" required={false} placeholder="Optional">Service address</Field>
              <button className={button} type="submit">Save customer</button>
            </form>
            <div className="mt-5 space-y-2">{customers.length ? customers.slice(0,8).map(c=>
              <div key={c.id} className="rounded-xl border border-white/10 bg-black/30 px-3 py-3"><strong className="block">{c.name}</strong><small className="text-[#b9b1a4]">{c.phone || c.email || 'Customer saved'}</small></div>) : <Empty text="No customers yet. Add your first customer above." />}</div>
          </section>

          <section className={card} id="quotes">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Step 2</p>
            <h2 className="mt-1 text-xl font-bold">Quotations</h2>
            <p className="mb-4 mt-2 text-sm text-[#c7bba7]">Enter materials, labour and transport. SCP calculates a transparent total. </p>
            <form action={addProviderQuote} className="space-y-3">
              <label className={label}>Customer
                <select className={input+' mt-1'} name="customer_id" required defaultValue="" disabled={!customers.length}>
                  <option value="" disabled>Select a customer</option>
                  {customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <Field name="title" placeholder="e.g. Interior painting">Job / quotation title</Field>
              <label className={label}>Scope of work
                <textarea className={input+' mt-1 min-h-24'} name="description" maxLength={4000} placeholder="Work to be done, materials, assumptions..." />
              </label>
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3">
                <MoneyField name="materials" caption="Materials" />
                <MoneyField name="labour" caption="Labour" />
                <MoneyField name="travel" caption="Transport" />
              </div>
              <button className={button} type="submit" disabled={!customers.length}>Create quotation</button>
            </form>
            <div className="mt-5 space-y-3">
              {quotes.length ? quotes.slice(0,12).map(q=>{
                const already = jobByQuote.get(q.id);
                return <article className="rounded-xl border border-white/10 bg-black/25 p-3" key={q.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong>{q.title}</strong><span className="text-amber-200">{money(q.total_cents)}</span></div>
                  <p className="mt-1 text-xs text-[#c3b7a6]">{customerName.get(q.customer_id) || 'Customer'} · {q.status}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className={secondary} onClick={()=>setDoc({kind:"quote",id:q.id})}>View / print quotation</button>
                    {!already && q.status!=='declined' && <form className="flex flex-wrap items-center gap-2" action={acceptProviderQuote}>
                      <input type="hidden" name="quote_id" value={q.id}/>
                      <input type="date" name="scheduled_for" aria-label="Optional job date" className={input+' max-w-44'} />
                      <button className={secondary} type="submit">Record acceptance + create job</button>
                    </form>}
                  </div>
                </article>;
              }) : <Empty text="Create a quotation after saving a customer." />}
            </div>
          </section>

          <section className={card} id="jobs">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Step 3</p>
            <h2 className="mt-1 text-xl font-bold">Your jobs</h2>
            <p className="mb-4 mt-2 text-sm text-[#c7bba7]">When the customer accepts your quotation, create a job and record its completion.</p>
            <div className="space-y-3">
              {jobs.length ? jobs.slice(0,30).map(j=>{
                const q=quoteById.get(j.quote_id);
                const invoiced=invoiceByJob.get(j.id);
                return <article className="rounded-xl border border-white/10 bg-black/25 p-3" key={j.id}>
                  <strong className="block">{q?.title ?? 'Service job'}</strong>
                  <p className="mt-1 text-xs text-[#c3b7a6]">{j.status.replaceAll('_',' ')}{j.scheduled_for ? ' · '+j.scheduled_for : ''}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {j.status!=='completed' && <form action={completeProviderJob}>
                      <input type="hidden" name="job_id" value={j.id}/>
                      <button className={secondary} type="submit">Mark completed</button>
                    </form>}
                    {j.status==='completed' && !invoiced && <form action={issueProviderInvoice} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="job_id" value={j.id}/>
                      <label className="text-xs">Invoice due <input className={input+' mt-1 max-w-44'} name="due_on" type="date" defaultValue={date()}/></label>
                      <button className={secondary} type="submit">Issue invoice</button>
                    </form>}
                    {invoiced && <button type="button" className={secondary} onClick={()=>setDoc({kind:"invoice",id:invoiced.id})}>View invoice</button>}
                  </div>
                </article>;
              }) : <Empty text="Once a quotation is accepted, its job appears here." />}
            </div>
          </section>

          <section className={card} id="invoices">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Steps 4–5</p>
            <h2 className="mt-1 text-xl font-bold">Invoices & payments</h2>
            <p className="mb-4 mt-2 text-sm text-[#c7bba7]">Issue an invoice after completing a job, then record payments you actually receive. Check amounts carefully: recorded payments cannot currently be edited.</p>
            <div className="space-y-3">
              {invoices.length ? invoices.slice(0,30).map(i=>{
                const paid = Number(i.paid_cents);
                const outstanding = Math.max(0, Number(i.amount_cents)-paid);
                return <article className="rounded-xl border border-white/10 bg-black/25 p-3" key={i.id}>
                  <strong className="break-all text-sm text-amber-100">{i.invoice_number}</strong>
                  <p className="mt-1 text-xs text-[#c3b7a6]">Total {money(i.amount_cents)} · Recorded {money(paid)} · <span className="text-amber-200">Outstanding {money(outstanding)}</span></p>
                  <button type="button" className={secondary+' mt-3'} onClick={()=>setDoc({kind:"invoice",id:i.id})}>View / print invoice</button>
                  {outstanding>0 && <form action={recordProviderPayment} className="mt-3 space-y-2 border-t border-white/10 pt-3">
                    <input type="hidden" name="invoice_id" value={i.id}/>
                    <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                      <Field name="amount" type="number" min="0.01" max={(outstanding/100).toFixed(2)} step="0.01">Amount received (R)</Field>
                      <label className={label}>Method <select className={input+' mt-1'} name="method" defaultValue="bank_transfer">
                        <option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option>
                      </select></label>
                    </div>
                    <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                      <Field name="received_on" type="date" defaultValue={date()}>Received on</Field>
                      <Field name="reference" required={false} placeholder="Optional">Reference</Field>
                    </div>
                    <button className={button} type="submit">Record received payment</button>
                  </form>}
                </article>;
              }) : <Empty text="Completed jobs can be turned into invoices." />}
            </div>
          </section>
        </div>
      </>
    </div>
  </main>;
}
