import {notFound,redirect} from 'next/navigation';
import {requireProviderBusinessAccount} from '@/services/providerBusinessAccess';
import {Editor,Field,primary,today} from '../../../document-fields';
import {issueProviderInvoice} from '../../../actions';
import '../../../suite.css';
export const dynamic='force-dynamic';
export default async function PrepareInvoice({params}:{params:Promise<{id:string}>}){
 const {id}=await params;if(!/^[0-9a-f-]{36}$/i.test(id))notFound();
 const {supabase,providerId}=await requireProviderBusinessAccount();
 const [job,existing,settings]=await Promise.all([supabase.from('provider_business_jobs').select('id,quote_id,status').eq('provider_id',providerId).eq('id',id).maybeSingle(),supabase.from('provider_business_invoices').select('id').eq('provider_id',providerId).eq('job_id',id).maybeSingle(),supabase.from('provider_business_document_settings').select('invoice_terms').eq('provider_id',providerId).maybeSingle()]);
 if(existing.data)redirect('/artisan-business/tools/invoice/'+existing.data.id);
 if(job.error||job.data?.status!=='completed'||existing.error||settings.error)notFound();
 const quote=await supabase.from('provider_business_quotes').select('title,total_cents').eq('provider_id',providerId).eq('id',job.data.quote_id).maybeSingle();
 if(quote.error||!quote.data)notFound();
 return <Editor title="Prepare invoice"><form action={issueProviderInvoice} className="space-y-4">
 <input type="hidden" name="job_id" value={id}/><div className="rounded-xl border border-amber-300/25 p-4"><p>{quote.data.title}</p><strong className="text-2xl text-amber-200">{new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(Number(quote.data.total_cents)/100)}</strong><p className="text-xs text-[#bdb5a8]">Amount from the accepted quotation.</p></div>
 <Field name="invoice_number" label="Invoice number" placeholder="Automatic if blank" maxLength={60}/>
 <div className="grid gap-3 sm:grid-cols-2"><Field name="document_date" label="Invoice date" type="date" value={today()} required/><Field name="due_on" label="Payment due date (optional)" type="date" value={today()}/></div>
 <Field name="terms" label="Invoice terms" value={settings.data?.invoice_terms||''} multiline maxLength={2000}/>
 <p className="rounded-xl bg-amber-300/10 p-3 text-sm text-amber-100">Review the details before issuing. Your invoice number, issue date, terms and amount cannot be silently changed after issue.</p><button className={primary}>Confirm &amp; issue invoice</button>
 </form></Editor>;
}