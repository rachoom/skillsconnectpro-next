import type { Metadata } from 'next';
import Link from 'next/link';
import { requireProviderBusinessAccount } from '@/services/providerBusinessAccess';
import {
  addProviderCustomer, addProviderQuote, acceptProviderQuote, completeProviderJob,
  issueProviderInvoice, recordProviderPayment,
} from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Provider Business Tools | Skills Connect Pro' };

type Customer = { id: string; name: string; phone: string; email: string; address: string };
type Quote = { id: string; customer_id: string; title: string; status: string; total_cents: number; created_at: string };
type Job = { id: string; quote_id: string; status: string; scheduled_for: string | null };
type Invoice = { id: string; job_id: string; invoice_number: string; amount_cents: number; due_on: string | null };
type Payment = { id: string; invoice_id: string; amount_cents: number; method: string };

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
const card = 'rounded-2xl border border-amber-300/20 bg-[#171614] p-4 sm:p-6 shadow-lg';
const input = 'w-full min-w-0 rounded-xl border border-white/15 bg-[#0c0c0c] px-3 py-3 text-base text-[#f7f1e4] outline-none focus:border-amber-300';
const label = 'block text-sm font-medium text-[#eee5cf]';
const button = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-[#ffe14b] px-4 py-2 font-bold text-[#171305] hover:bg-[#ffec8b]';
const secondary = 'inline-flex min-h-10 items-center justify-center rounded-xl border border-amber-300/50 px-3 py-2 text-sm text-amber-200 hover:bg-amber-300/10';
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

export default async function ProviderBusinessTools({ searchParams }:{searchParams:Promise<{notice?:string}>}) {
  const { supabase, providerId } = await requireProviderBusinessAccount();
  const query = await searchParams;
  const [customerResult, quoteResult, jobResult, invoiceResult, paymentResult] = await Promise.all([
    supabase.from('provider_business_customers').select('id,name,phone,email,address').eq('provider_id', providerId).order('created_at', {ascending:false}).limit(200),
    supabase.from('provider_business_quotes').select('id,customer_id,title,status,total_cents,created_at').eq('provider_id', providerId).order('created_at', {ascending:false}).limit(200),
    supabase.from('provider_business_jobs').select('id,quote_id,status,scheduled_for').eq('provider_id', providerId).order('created_at', {ascending:false}).limit(200),
    supabase.from('provider_business_invoices').select('id,job_id,invoice_number,amount_cents,due_on').eq('provider_id', providerId).order('issued_at', {ascending:false}).limit(200),
    supabase.from('provider_business_payments').select('id,invoice_id,amount_cents,method').eq('provider_id', providerId).order('created_at', {ascending:false}).limit(1000),
  ]);

  const error = [customerResult, quoteResult, jobResult, invoiceResult, paymentResult].find(r => r.error)?.error;
  const customers = (customerResult.data ?? []) as Customer[];
  const quotes = (quoteResult.data ?? []) as Quote[];
  const jobs = (jobResult.data ?? []) as Job[];
  const invoices = (invoiceResult.data ?? []) as Invoice[];
  const payments = (paymentResult.data ?? []) as Payment[];
  const customerName = new Map(customers.map(c => [c.id, c.name]));
  const quoteById = new Map(quotes.map(q => [q.id, q]));
  const invoiceByJob = new Map(invoices.map(i => [i.job_id, i]));
  const jobByQuote = new Map(jobs.map(j => [j.quote_id, j]));
  const paidByInvoice = new Map<string, number>();
  for (const payment of payments) paidByInvoice.set(payment.invoice_id, (paidByInvoice.get(payment.invoice_id) ?? 0) + Number(payment.amount_cents));
  const receivable = invoices.reduce((sum, i) => sum + Math.max(0, Number(i.amount_cents) - (paidByInvoice.get(i.id) ?? 0)), 0);

  return <main className="min-h-screen bg-[#0b0b0b] px-4 py-6 text-[#f5efe0] sm:px-6" data-workspace-shell data-workspace-content>
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="rounded-2xl border border-amber-300/25 bg-gradient-to-br from-[#252015] to-[#11110f] px-5 py-6 sm:p-8">
        <Link className="text-sm font-semibold text-amber-300 underline" href="/artisan-business">← Back to Provider Workspace</Link>
        <p className="mt-5 text-xs font-extrabold uppercase tracking-[.2em] text-amber-300">SCP · Provider Business Suite</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-[#fff2d2] sm:text-4xl">Run your service business</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#d8cdb7]">Manage your own customers and jobs, even when they came from outside the SCP marketplace. Start with a customer, prepare a quotation, then turn accepted work into a job and an invoice.</p>
        <p className="mt-3 text-xs text-[#c4b79d]">Recorded payments are bookkeeping entries only. SCP has not collected, verified or transferred these funds.</p>
      </header>

      {query.notice && notices[query.notice] && <p role="status" className="rounded-xl border border-amber-300/50 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">{notices[query.notice]}</p>}
      {error ? <section className={card}><h2 className="text-xl font-bold">Business tools not ready</h2><p className="mt-3 text-[#d7cab2]">The new business records could not be loaded. The database migration may still need to be applied in this environment. Existing marketplace and property management tools are unaffected.</p></section> :
      <>
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Business summary">
          {[['Customers', customers.length.toString()], ['Quotations', quotes.length.toString()], ['Jobs', jobs.length.toString()], ['Outstanding', money(receivable)]].map(([title,value])=>
            <div key={title} className="rounded-xl border border-amber-300/20 bg-[#191714] p-4"><p className="text-xs text-[#d5c9b3]">{title}</p><strong className="mt-1 block break-words text-xl text-amber-200">{value}</strong></div>
          )}
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <section className={card} id="customers">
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
            <div className="mt-5 space-y-2">{customers.length ? customers.slice(0,8).map(c=>
              <div key={c.id} className="rounded-xl border border-white/10 bg-black/30 px-3 py-3"><strong className="block">{c.name}</strong><small className="text-[#b9b1a4]">{c.phone || c.email || 'Customer saved'}</small></div>) : <Empty text="No customers yet. Add your first customer above." />}</div>
          </section>

          <section className={card} id="quotes">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Step 2</p>
            <h2 className="mt-1 text-xl font-bold">Smart quotation foundation</h2>
            <p className="mb-4 mt-2 text-sm text-[#c7bba7]">Enter materials, labour and transport. SCP calculates a transparent total. AI assistance can be layered on later.</p>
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
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                    <Link className={secondary} href={'/artisan-business/tools/quote/'+q.id}>View / print quotation</Link>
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
                    {invoiced && <Link className={secondary} href={'/artisan-business/tools/invoice/'+invoiced.id}>View invoice</Link>}
                  </div>
                </article>;
              }) : <Empty text="Once a quotation is accepted, its job appears here." />}
            </div>
          </section>

          <section className={card} id="invoices">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Steps 4–5</p>
            <h2 className="mt-1 text-xl font-bold">Invoices & payments</h2>
            <p className="mb-4 mt-2 text-sm text-[#c7bba7]">Issue an invoice after completing a job, then record payments you actually receive. Payment entries are not gateway transactions.</p>
            <div className="space-y-3">
              {invoices.length ? invoices.slice(0,30).map(i=>{
                const paid = paidByInvoice.get(i.id) || 0;
                const outstanding = Math.max(0, Number(i.amount_cents)-paid);
                return <article className="rounded-xl border border-white/10 bg-black/25 p-3" key={i.id}>
                  <strong className="break-all text-sm text-amber-100">{i.invoice_number}</strong>
                  <p className="mt-1 text-xs text-[#c3b7a6]">Total {money(i.amount_cents)} · Recorded {money(paid)} · <span className="text-amber-200">Outstanding {money(outstanding)}</span></p>
                  <Link className={secondary+' mt-3'} href={'/artisan-business/tools/invoice/'+i.id}>View / print invoice</Link>
                  {outstanding>0 && <form action={recordProviderPayment} className="mt-3 space-y-2 border-t border-white/10 pt-3">
                    <input type="hidden" name="invoice_id" value={i.id}/>
                    <div className="grid grid-cols-2 gap-2">
                      <Field name="amount" type="number" min="0.01" max={(outstanding/100).toFixed(2)} step="0.01">Amount received (R)</Field>
                      <label className={label}>Method <select className={input+' mt-1'} name="method" defaultValue="bank_transfer">
                        <option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option>
                      </select></label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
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
      </>}
    </div>
  </main>;
}
