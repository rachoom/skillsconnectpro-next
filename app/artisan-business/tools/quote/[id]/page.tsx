import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireProviderBusinessAccount } from '@/services/providerBusinessAccess';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { PrintDocumentButton } from '../../print-button';

export const dynamic='force-dynamic';
const money=(n:number)=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(Number(n)/100);
const formatDate=(v:string)=>new Date(v).toLocaleDateString('en-ZA',{day:'numeric',month:'long',year:'numeric'});
type Props={params:Promise<{id:string}>};

export default async function ProviderPrintableQuote({params}:Props){
  const {id}=await params;
  if(!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const {supabase,providerId}=await requireProviderBusinessAccount();
  const {data:quote,error}=await supabase.from('provider_business_quotes')
    .select('id,customer_id,title,description,materials_cents,labour_cents,travel_cents,total_cents,status,created_at')
    .eq('provider_id',providerId).eq('id',id).maybeSingle();
  if(error||!quote) notFound();
  const [customerResult,profileResult]=await Promise.all([
    supabase.from('provider_business_customers').select('name,email,phone,address')
      .eq('provider_id',providerId).eq('id',quote.customer_id).maybeSingle(),
    getSupabaseAdmin().from('artisans').select('name,first_name,last_name,phone,email,location')
      .eq('id',providerId).maybeSingle(),
  ]);
  if(customerResult.error||!customerResult.data)notFound();
  const customer=customerResult.data;
  const provider=profileResult.data;
  const providerName=provider?.name||[provider?.first_name,provider?.last_name].filter(Boolean).join(' ')||'SCP Service Provider';
  const rows=[['Materials',quote.materials_cents],['Labour',quote.labour_cents],['Transport',quote.travel_cents]] as const;
  return <main className="min-h-screen bg-[#101010] px-4 py-6 text-[#1b1b1b] print:bg-white print:p-0">
    <div className="mx-auto max-w-3xl space-y-4">
      <nav className="flex flex-wrap items-center justify-between gap-3 text-amber-200 print:hidden">
        <Link href="/artisan-business/tools" className="underline">← Business Tools</Link><PrintDocumentButton/>
      </nav>
      <article className="rounded-2xl bg-white p-6 shadow-2xl sm:p-10 print:rounded-none print:p-4 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-4 border-b-4 border-[#eac035] pb-6">
          <div><p className="text-sm font-extrabold uppercase tracking-[.18em] text-[#88661c]">Skills Connect Pro</p>
            <h1 className="mt-2 text-3xl font-black">QUOTATION</h1><p className="mt-2 font-bold">{providerName}</p>
            <p className="text-sm">{provider?.phone||''} {provider?.email||''}</p>
            <p className="text-sm">{provider?.location||''}</p></div>
          <div className="text-sm"><p><b>Reference</b> Q-{String(quote.id).slice(0,12).toUpperCase()}</p>
            <p><b>Prepared</b> {formatDate(quote.created_at)}</p><p><b>Status</b> {quote.status}</p></div>
        </header>
        <section className="mt-6"><p className="text-xs font-bold uppercase text-[#846514]">Prepared for</p>
          <h2 className="mt-1 text-xl font-bold">{customer.name}</h2><p className="text-sm">{customer.address}</p>
          <p className="text-sm">{customer.email} {customer.phone}</p>
        </section>
        <section className="mt-8"><h2 className="text-xl font-bold">{quote.title}</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{quote.description || 'Scope subject to customer confirmation.'}</p></section>
        <table className="mt-8 w-full border-collapse text-sm"><thead><tr className="border-b-2 border-[#d5b146] text-left"><th className="py-3">Cost component</th><th className="py-3 text-right">Amount</th></tr></thead>
          <tbody>{rows.map(([name,cents])=><tr className="border-b border-[#ddd]" key={name}><td className="py-3">{name}</td><td className="py-3 text-right">{money(Number(cents))}</td></tr>)}
            <tr className="font-extrabold"><td className="py-4">Total quoted</td><td className="py-4 text-right text-xl">{money(Number(quote.total_cents))}</td></tr>
          </tbody></table>
        <footer className="mt-12 border-t pt-5 text-xs leading-5 text-[#555]">
          <p>Issued by the named service provider using Skills Connect Pro business tools. Quotation subject to written acceptance and any agreed terms. Prices shown in ZAR; VAT treatment is not specified in this document.</p>
        </footer>
      </article>
    </div>
  </main>;
}
