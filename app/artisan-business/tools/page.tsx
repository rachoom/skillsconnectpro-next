import {businessToday} from '@/services/businessBookingDate.mjs';
import {Exchange,type ExchangeItem} from '@/components/maintenance/Exchange';
import { readById, pageOf } from '@/services/recordPages.mjs';
import type { Metadata } from 'next';
import Link from 'next/link';
import {Users, FileText, CalendarCheck, Receipt} from 'lucide-react';
import './suite.css';
import { requireProviderBusinessAccount } from '@/services/providerBusinessAccess';
import {
  addProviderCustomer, addProviderQuote, acceptProviderQuote, completeProviderJob,
  recordProviderPayment,
} from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Provider Business Tools | Skills Connect Pro' };

type Customer = { id: string; name: string; phone: string; email: string; address: string; created_at:string };
type Quote = { id: string; customer_id: string; title: string; status: string; quote_number:string; total_cents: number; created_at: string };
type Job = { id: string; quote_id: string; status: string; created_at:string; scheduled_for: string | null };
type Invoice = { id: string; job_id: string; invoice_number: string; amount_cents: number; paid_cents: number; issued_at:string; due_on: string | null };

const notices: Record<string, string> = {
  'customer-added': 'Customer saved.',
  'quote-added': 'Quotation saved.',
  'job-added': 'Customer acceptance recorded and job created.',
  'job-finished': 'Job marked complete.',
  'invoice-added': 'Invoice created.',
  'payment-added': 'Payment recorded. This is a manual record, not a verified online payment.',
  'duplicate-number': 'That document number is already in use. Choose a different one.',
  'invalid-input': 'Please check the details and try again.',
  'save-failed': 'Unable to save. Please try again; no payment was charged.',
  'not-available': 'Record unavailable or no longer eligible for this action.',
  'amount-too-high': 'The amount exceeds the outstanding invoice balance.',
};
const noticeSection: Record<string,string> = {'customer-added':'customers','quote-added':'quotes','job-added':'jobs','job-finished':'jobs','invoice-added':'invoices','payment-added':'invoices'};
const card = 'min-w-0 rounded-2xl border border-amber-300/20 bg-[#171614] p-4 sm:p-6 shadow-lg';
const input = 'w-full min-w-0 rounded-xl border border-white/15 bg-[#0c0c0c] px-3 py-3 text-base text-[#f7f1e4] outline-none focus:border-amber-300';
const label = 'block text-sm font-medium text-[#eee5cf]';
const button = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-[#ffe14b] px-4 py-2 font-bold text-[#171305] hover:bg-[#ffec8b]';
const secondary = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300/50 px-3 py-2 text-sm text-amber-200 hover:bg-amber-300/10';
const date = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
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

export default async function ProviderBusinessTools({ searchParams }:{searchParams:Promise<{notice?:string;list?:string;page?:string;unpaid?:string;find?:string}>}) {
  const { supabase, providerId } = await requireProviderBusinessAccount();
  const query = await searchParams;
  const currentNotice = query.notice && notices[query.notice];
  const targetSection = query.notice ? noticeSection[query.notice] : undefined;
  const noticeFor = (section?:string) => currentNotice && targetSection === section ? <p role="status" data-suite-notice className="my-3 rounded-xl border border-amber-300/50 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">{currentNotice}</p> : null;
  const [customerResult, quoteResult, jobResult, invoiceResult, exchange, summaryResult] = await Promise.all([
    readById(() => supabase.from('provider_business_customers').select('id,name,phone,email,address,created_at').eq('provider_id', providerId)),
    readById(() => supabase.from('provider_business_quotes').select('id,customer_id,title,status,quote_number,total_cents,created_at').eq('provider_id', providerId)),
    readById(() => supabase.from('provider_business_jobs').select('id,quote_id,status,scheduled_for,created_at').eq('provider_id', providerId)),
    readById(() => supabase.from('provider_business_invoices').select('id,job_id,invoice_number,amount_cents,paid_cents,due_on,issued_at').eq('provider_id', providerId)),
    supabase.rpc('maintenance_exchange_list',{p_request:null,p_provider:providerId}),
    supabase.rpc('provider_business_summary', {p_provider_id: providerId}),
  ]);

  const error = [customerResult, quoteResult, jobResult, invoiceResult, summaryResult].find(r => r.error)?.error;
  const newest=(a:{created_at:string},b:{created_at:string})=>Date.parse(b.created_at)-Date.parse(a.created_at);
  const customers = (customerResult.data ?? []) as Customer[];
  customers.sort(newest);
  const quotes = (quoteResult.data ?? []) as Quote[];
  quotes.sort(newest);
  const jobs = (jobResult.data ?? []) as Job[];
  jobs.sort(newest);
  const invoices = (invoiceResult.data ?? []) as Invoice[];
  invoices.sort((a,b)=>Date.parse(b.issued_at)-Date.parse(a.issued_at));
  const summary = summaryResult.data?.[0];
  const linked:ExchangeItem[]=Array.isArray(exchange.data)?exchange.data:[];
  const exchangeByQuote=new Map(linked.filter(x=>x.quoteId).map(x=>[x.quoteId,x]));
  const customerName = new Map(customers.map(c => [c.id, c.name]));
  const quoteById = new Map(quotes.map(q => [q.id, q]));
  const invoiceByJob = new Map(invoices.map(i => [i.job_id, i]));
  const jobsById = new Map(jobs.map(j=>[j.id,j]));
  const jobByQuote = new Map(jobs.map(j => [j.quote_id, j]));

  const find=(typeof query.find==='string'?query.find:'').trim().toLowerCase().slice(0,100);
  const filter=(...parts:(string|undefined)[])=>parts.join(' ').toLowerCase().includes(find);
  const pageFor=(key:string)=>key===query.list?query.page:1;
  const customerPage=pageOf(customers.filter(c=>filter(c.name,c.phone,c.email)),pageFor('customers'),8);
  const quotePage=pageOf(quotes.filter(q=>filter(q.title,q.quote_number,customerName.get(q.customer_id))),pageFor('quotes'),12);
  const jobPage=pageOf(jobs.filter(j=>{const q=quoteById.get(j.quote_id);return filter(q?.title,q?.quote_number,q&&customerName.get(q.customer_id))}),pageFor('jobs'),15);
  const invoicePage=pageOf(invoices.filter(i=>{
    const j=jobsById.get(i.job_id),q=j&&quoteById.get(j.quote_id);
    return (query.unpaid!=='1'||Number(i.amount_cents)>Number(i.paid_cents))&&filter(i.invoice_number,q?.title,q&&customerName.get(q.customer_id));
  }),pageFor('invoices'),15);
  const pager=(list:string,{page,pages}:{page:number;pages:number})=>{
    const href=(n:number)=>'?'+new URLSearchParams({list,page:String(n),find,unpaid:query.unpaid==='1'?'1':'0'})+'#'+list;
    return pages>1?<nav aria-label={list+' pages'} className="mt-4 flex flex-wrap items-center gap-3">
      {page>1&&<Link className={secondary} href={href(page-1)}>Previous</Link>}
      <span>{page} of {pages}</span>
      {page<pages&&<Link className={secondary} href={href(page+1)}>Next</Link>}
    </nav>:null;
  };
  return <main className="min-h-screen bg-[#0b0b0b] px-4 py-6 text-[#f5efe0] sm:px-6" data-provider-suite data-workspace-shell data-workspace-content>
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="rounded-2xl border border-amber-300/25 bg-gradient-to-br from-[#252015] to-[#11110f] px-4 py-5 sm:p-8">
        <Link className="text-sm font-semibold text-amber-300 underline" href="/artisan-business">← Back to Provider Workspace</Link>
        <p className="mt-5 text-xs font-extrabold uppercase tracking-[.2em] text-amber-300">SCP · Provider Business Suite</p>
        <h1 className="mt-2 text-2xl font-black tracking-tight text-[#fff2d2] sm:text-4xl">Run your service business</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#d8cdb7]">Manage your own customers, quotations, jobs and invoices — including work outside the SCP marketplace.</p>
        <Link href="/artisan-business/tools/settings" className={button+" mt-4"}>⚙ Document & business settings</Link><p className="mt-3 text-xs text-[#c4b79d]">Recorded payments are bookkeeping entries only. SCP has not collected, verified or transferred these funds.</p>
      </header>

      {noticeFor()}
      <Exchange items={linked} providerView unavailable={!!exchange.error}/>
      {error || !summary ? <section className={card}><h2 className="text-xl font-bold">Business tools not ready</h2><p className="mt-3 text-[#d7cab2]">The new business records could not be loaded. The database migration may still need to be applied in this environment. Existing marketplace and property management tools are unaffected.</p></section> :
      <>
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Business summary">
          {[['Customers', String(summary.customer_count)], ['Quotations', String(summary.quote_count)], ['Jobs', String(summary.job_count)], ['Outstanding', money(summary.outstanding_cents)]].map(([title,value])=>
            <div key={title} className="rounded-xl border border-amber-300/20 bg-[#191714] p-4"><p className="text-xs text-[#d5c9b3]">{title}</p><strong className="mt-1 block break-words text-xl text-amber-200">{value}</strong></div>
          )}
        </section>

        <nav aria-label="Business tools" className="provider-tool-nav">
          {[{id:'customers',label:'Customers',Icon:Users},{id:'quotes',label:'Quotations',Icon:FileText},{id:'jobs',label:'Jobs',Icon:CalendarCheck},{id:'invoices',label:'Invoices & payments',Icon:Receipt}].map(({id,label,Icon})=><a key={id} data-tool-link href={'#'+id}><Icon size={20} aria-hidden="true"/><span>{label}</span></a>)}
        </nav>
        <form method="get" className={card}>
          <label className={label}>Search names, job titles or document numbers
          <input name="find" type="search" defaultValue={find} maxLength={100} className={input}/></label>
          <div className="mt-3 flex flex-wrap items-center gap-2"><button className={button}>Search</button>
          <Link href="/artisan-business/tools?unpaid=1#invoices" className={secondary}>Outstanding invoices</Link>
          <Link href="/artisan-business/tools" className={secondary}>Show all</Link></div>
          <p className="mt-3 text-sm">Summary totals include all records. Search filters the lists below.</p>
        </form>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <section className={card} id="customers">
            {noticeFor('customers')}
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Step 1</p>
            <h2 className="mt-1 text-xl font-bold">Your customers</h2>
            <p className="mb-4 mt-2 text-sm text-[#c7bba7]">Add a customer from your own business network or a referral.</p>
            <form action={addProviderCustomer} className="space-y-3">
              <Field name="name" placeholder="Customer or company name">Customer name</Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field name="phone" required={false} type="tel" placeholder="Optional">Phone number</Field>
                <Field name="email" required={false} type="email" placeholder="Optional">Email</Field>
              </div>
              <Field name="address" required={false} placeholder="Optional">Service address</Field>
              <button className={button} type="submit">Save customer</button>
            </form>
            <div className="mt-5 space-y-2">{customerPage.rows.length ? customerPage.rows.map(c=>
              <div key={c.id} className="rounded-xl border border-white/10 bg-black/30 px-3 py-3"><strong className="block">{c.name}</strong><small className="text-[#b9b1a4]">{c.phone || c.email || 'Customer saved'}</small></div>) : find ? <Empty text="No matching records." /> : <Empty text="No customers yet. Add your first customer above." />}</div>
          {pager('customers',customerPage)}
          </section>

          <section className={card} id="quotes">
            {noticeFor('quotes')}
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
              <details className="rounded-xl border border-white/15 p-3"><summary className="cursor-pointer text-sm font-semibold text-amber-200">Quotation number, date & validity</summary><div className="mt-3 space-y-3"><Field name="quote_number" required={false} placeholder="Automatic if blank">Quotation number</Field><Field name="document_date" type="date" defaultValue={date()}>Quotation date</Field><Field name="valid_until" type="date" required={false}>Valid until</Field><p className="text-xs text-[#c4b79d]">Default terms are applied from business settings. You can edit them in the draft.</p></div></details><button className={button} type="submit" disabled={!customers.length}>Create draft quotation</button>
            </form>
            <div className="mt-5 space-y-3">
              {quotePage.rows.length ? quotePage.rows.map(q=>{
                const already = jobByQuote.get(q.id);
                const shared=exchangeByQuote.get(q.id);
                return <article className="rounded-xl border border-white/10 bg-black/25 p-3" key={q.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong>{q.title}</strong><span className="text-amber-200">{money(q.total_cents)}</span></div>
                  <p className="mt-1 text-xs text-[#c3b7a6]">{customerName.get(q.customer_id) || 'Customer'} · {q.quote_number} · {q.status==='sent'?'Finalized':q.status}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link className={secondary} href={'/artisan-business/tools/quote/'+q.id}>View / share quotation</Link>{q.status==='draft'&&<Link className={secondary} href={'/artisan-business/tools/quote/'+q.id+'/edit'}>Edit draft</Link>}
                    {shared&&<a className={secondary} href="#linked-quotations">Manager decision · {shared.status.replaceAll('_',' ')}</a>}
                    {!already && (!shared||shared.status==='approved') && q.status!=='declined' && <form className="flex flex-wrap items-center gap-2" action={acceptProviderQuote}>
                      <input type="hidden" name="quote_id" value={q.id}/>
                       {shared ? <span className="text-sm">{shared.confirmedVisit?'Confirmed visit · '+shared.confirmedVisit:'The manager will confirm the visit date.'}</span>
                        : <input type="date" name="scheduled_for" aria-label="Optional job date" className={input+' max-w-44'} />}
                      <button className={secondary} type="submit">{shared?'Create approved job':'Record acceptance + create job'}</button>
                    </form>}
                  </div>
                </article>;
              }) : find ? <Empty text="No matching records." /> : <Empty text="Create a quotation after saving a customer." />}
            </div>
          {pager('quotes',quotePage)}
          </section>

          <section className={card} id="jobs">
            {noticeFor('jobs')}
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Step 3</p>
            <h2 className="mt-1 text-xl font-bold">Your jobs</h2>
            <p className="mb-4 mt-2 text-sm text-[#c7bba7]">When the customer accepts your quotation, create a job and record its completion.</p>
            <div className="space-y-3">
              {jobPage.rows.length ? jobPage.rows.map(j=>{
                const q=quoteById.get(j.quote_id);
                const invoiced=invoiceByJob.get(j.id);
                const link=exchangeByQuote.get(j.quote_id);
                const active=['planned','in_progress'].includes(j.status)&&link?.status!=='cancelled';
                const futureVisit=!!link?.confirmedVisit&&link.confirmedVisit>businessToday();
                return <article className="rounded-xl border border-white/10 bg-black/25 p-3" key={j.id}>
                  <strong className="block">{q?.title ?? 'Service job'}</strong>
                  <p className="mt-1 text-xs text-[#c3b7a6]">{j.status.replaceAll('_',' ')}{j.scheduled_for ? ' · '+j.scheduled_for : ''}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {active && futureVisit && <p className="text-sm text-amber-100">Complete this job on or after the visit. Ask the manager to correct the date if it changed.</p>}
                    {active && !futureVisit && <form action={completeProviderJob}>
                      <input type="hidden" name="job_id" value={j.id}/>
                      <button className={secondary} type="submit">Mark completed</button>
                    </form>}
                    {j.status==='completed' && !invoiced && <Link className={secondary} href={'/artisan-business/tools/job/'+j.id+'/invoice'}>Prepare invoice</Link>}
                    {invoiced && <Link className={secondary} href={'/artisan-business/tools/invoice/'+invoiced.id}>View invoice</Link>}
                  </div>
                </article>;
              }) : find ? <Empty text="No matching records." /> : <Empty text="Once a quotation is accepted, its job appears here." />}
            </div>
          {pager('jobs',jobPage)}
          </section>

          <section className={card} id="invoices">
            {noticeFor('invoices')}
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Steps 4–5</p>
            <h2 className="mt-1 text-xl font-bold">{query.unpaid==='1'?'Outstanding invoices':'Invoices & payments'}</h2>
            <p className="mb-4 mt-2 text-sm text-[#c7bba7]">Issue an invoice after completing a job, then record payments you actually receive. Check amounts carefully: recorded payments cannot currently be edited.</p>
            <div className="space-y-3">
              {invoicePage.rows.length ? invoicePage.rows.map(i=>{
                const paid = Number(i.paid_cents);
                const outstanding = Math.max(0, Number(i.amount_cents)-paid);
                return <article className="rounded-xl border border-white/10 bg-black/25 p-3" key={i.id}>
                  <strong className="break-all text-sm text-amber-100">{i.invoice_number}</strong>
                  <p className="mt-1 text-xs text-[#c3b7a6]">Total {money(i.amount_cents)} · Recorded {money(paid)} · <span className="text-amber-200">Outstanding {money(outstanding)}</span></p>
                  <Link className={secondary+' mt-3'} href={'/artisan-business/tools/invoice/'+i.id}>View / share invoice</Link>
                  {outstanding>0 && <form action={recordProviderPayment} className="mt-3 space-y-2 border-t border-white/10 pt-3">
                    <input type="hidden" name="invoice_id" value={i.id}/>
                    <input type="hidden" name="payment_id" value={crypto.randomUUID()}/>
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
              }) : (find || query.unpaid==='1') ? <Empty text="No matching records." /> : <Empty text="Completed jobs can be turned into invoices." />}
            </div>
          {pager('invoices',invoicePage)}
          </section>
        </div>
      </>}
    </div>
  </main>;
}
