import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireProviderBusinessAccount } from '@/services/providerBusinessAccess';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { PrintDocumentButton } from '../../print-button';

export const dynamic='force-dynamic';
const money=(n:number)=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(Number(n)/100);
const formatDate=(v:string)=>new Date(v).toLocaleDateString('en-ZA',{day:'numeric',month:'long',year:'numeric'});
type Props={params:Promise<{id:string}>};

export default async function ProviderPrintableInvoice({params}:Props){
  const {id}=await params;
  if(!/^[0-9a-f-]{36}$/i.test(id))notFound();
  const {supabase,providerId}=await requireProviderBusinessAccount();
  const invoiceResult=await supabase.from('provider_business_invoices')
    .select('id,job_id,invoice_number,amount_cents,due_on,issued_at')
    .eq('provider_id',providerId).eq('id',id).maybeSingle();
  if(invoiceResult.error||!invoiceResult.data)notFound();
  const invoice=invoiceResult.data;
  const [jobResult,paymentsResult,profileResult]=await Promise.all([
    supabase.from('provider_business_jobs').select('id,quote_id').eq('provider_id',providerId).eq('id',invoice.job_id).maybeSingle(),
    supabase.from('provider_business_payments').select('amount_cents,received_on,method').eq('provider_id',providerId).eq('invoice_id',invoice.id).order('received_on'),
    getSupabaseAdmin().from('artisans').select('name,first_name,last_name,phone,email,location').eq('id',providerId).maybeSingle(),
  ]);
  if(jobResult.error||!jobResult.data||paymentsResult.error)notFound();
  const quoteResult=await supabase.from('provider_business_quotes').select('id,title,description,customer_id')
    .eq('provider_id',providerId).eq('id',jobResult.data.quote_id).maybeSingle();
  if(quoteResult.error||!quoteResult.data)notFound();
  const customerResult=await supabase.from('provider_business_customers').select('name,email,phone,address')
    .eq('provider_id',providerId).eq('id',quoteResult.data.customer_id).maybeSingle();
  if(customerResult.error||!customerResult.data)notFound();
  const provider=profileResult.data;
  const providerName=provider?.name||[provider?.first_name,provider?.last_name].filter(Boolean).join(' ')||'SCP Service Provider';
  const customer=customerResult.data;
  const paid=(paymentsResult.data||[]).reduce((total,row)=>total+Number(row.amount_cents),0);
  const due=Math.max(0,Number(invoice.amount_cents)-paid);
  return <main className="min-h-screen bg-[#101010] px-4 py-6 text-[#1b1b1b] print:bg-white print:p-0">
    <div className="mx-auto max-w-3xl space-y-4">
      <nav className="flex flex-wrap items-center justify-between gap-3 text-amber-200 print:hidden">
        <Link href="/artisan-business/tools" className="underline">← Business Tools</Link><PrintDocumentButton/>
      </nav>
      <article className="rounded-2xl bg-white p-6 shadow-2xl sm:p-10 print:rounded-none print:p-4 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-4 border-b-4 border-[#eac035] pb-6">
          <div><p className="text-sm font-extrabold uppercase tracking-[.18em] text-[#88661c]">Skills Connect Pro</p>
            <h1 className="mt-2 text-3xl font-black">INVOICE</h1><p className="mt-2 font-bold">{providerName}</p>
            <p className="text-sm">{provider?.phone||''} {provider?.email||''}</p>
            <p className="text-sm">{provider?.location||''}</p></div>
          <div className="text-sm"><p><b>Invoice</b> {invoice.invoice_number}</p>
            <p><b>Issued</b> {formatDate(invoice.issued_at)}</p>
            {invoice.due_on&&<p><b>Due</b> {formatDate(invoice.due_on)}</p>}</div>
        </header>
        <section className="mt-6"><p className="text-xs font-bold uppercase text-[#846514]">Bill to</p>
          <h2 className="mt-1 text-xl font-bold">{customer.name}</h2><p className="text-sm">{customer.address}</p>
          <p className="text-sm">{customer.email} {customer.phone}</p>
        </section>
        <section className="mt-8"><h2 className="text-lg font-bold">Services completed</h2>
          <p className="mt-2 font-semibold">{quoteResult.data.title}</p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{quoteResult.data.description}</p>
        </section>
        <table className="mt-8 w-full border-collapse text-sm">
          <tbody>
            <tr className="border-b border-[#ddd]"><td className="py-3">Services supplied</td><td className="py-3 text-right">{money(Number(invoice.amount_cents))}</td></tr>
            <tr className="border-b border-[#ddd]"><td className="py-3">Payments recorded</td><td className="py-3 text-right">{money(paid)}</td></tr>
            <tr className="font-extrabold"><td className="py-4">Outstanding balance</td><td className="py-4 text-right text-xl">{money(due)}</td></tr>
          </tbody>
        </table>
        <footer className="mt-12 border-t pt-5 text-xs leading-5 text-[#555]">
          <p>Issued by the named service provider using Skills Connect Pro business tools. Payment entries are reported by the provider and are not independently verified by SCP. This document does not claim VAT tax-invoice status.</p>
        </footer>
      </article>
    </div>
  </main>;
}
