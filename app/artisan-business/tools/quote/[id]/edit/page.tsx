import {notFound,redirect} from 'next/navigation';
import {requireProviderBusinessAccount} from '@/services/providerBusinessAccess';
import {Editor,Field,primary} from '../../../document-fields';
import {updateProviderQuote} from '../../../actions';
import '../../../suite.css';
export const dynamic='force-dynamic';
export default async function EditQuote({params}:{params:Promise<{id:string}>}){
 const {id}=await params;if(!/^[0-9a-f-]{36}$/i.test(id))notFound();
 const {supabase,providerId}=await requireProviderBusinessAccount();
 const {data:q,error}=await supabase.from('provider_business_quotes').select('id,title,description,materials_cents,labour_cents,travel_cents,quote_number,document_date,valid_until,terms,status').eq('provider_id',providerId).eq('id',id).maybeSingle();
 if(error||!q)notFound();const back='/artisan-business/tools/quote/'+id;if(q.status!=='draft')redirect(back);
 return <Editor title="Edit draft quotation" back={back}><form action={updateProviderQuote} className="space-y-4">
 <input type="hidden" name="quote_id" value={id}/>
 <Field name="quote_number" label="Quotation number" value={q.quote_number} maxLength={60} required/>
 <div className="grid gap-3 sm:grid-cols-2"><Field name="document_date" label="Quotation date" value={q.document_date} type="date" required/><Field name="valid_until" label="Valid until (optional)" value={q.valid_until||''} type="date"/></div>
 <Field name="title" label="Job title" value={q.title} required maxLength={160}/>
 <Field name="description" label="Scope of work" value={q.description} maxLength={4000} multiline/>
 <div className="grid gap-3 sm:grid-cols-3">{[['materials','Materials',q.materials_cents],['labour','Labour',q.labour_cents],['travel','Transport',q.travel_cents]].map(([name,label,cents])=><Field key={String(name)} name={String(name)} label={String(label)+' (R)'} value={(Number(cents)/100).toFixed(2)} type="number" step="0.01" min="0" max="999999999.99" required/>)}</div>
 <Field name="terms" label="Quotation terms" value={q.terms} maxLength={2000} multiline/>
 <button className={primary}>Save draft</button><p className="text-xs text-[#bdb5a8]">Finalize the quotation when you are ready to share it. Its number, date and amounts will then be locked.</p>
 </form></Editor>;
}