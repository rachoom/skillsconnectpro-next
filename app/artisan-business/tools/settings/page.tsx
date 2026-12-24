import {requireProviderBusinessAccount} from '@/services/providerBusinessAccess';
import {getProviderBusinessDocumentIssuer} from '@/services/providerBusinessDocuments';
import {saveProviderDocumentSettings} from '../actions';
import {Editor,Field,input,primary} from '../document-fields';
import '../suite.css';
export const dynamic='force-dynamic';
export default async function Settings({searchParams}:{searchParams:Promise<{notice?:string}>}){
 const {supabase,providerId}=await requireProviderBusinessAccount();
 const [result,profile]=await Promise.all([supabase.from('provider_business_document_settings').select('*').eq('provider_id',providerId).maybeSingle(),getProviderBusinessDocumentIssuer(providerId)]);
 const s=result.data||{};
 const messages:Record<string,string>={saved:'Business settings saved.',failed:'Could not save settings. Please try again.',invalid:'Check the business details and document prefixes.',logo:'Choose a valid PNG or JPEG image no larger than 200 KB.'};
 const q=await searchParams;const notice=q.notice?messages[q.notice]:null;
 return <Editor title="Document & business settings">{result.error?<p>Document settings are unavailable. Please try again later.</p>:<form action={saveProviderDocumentSettings} className="space-y-4">
 {notice&&<p role="status" className="rounded-xl border border-amber-300/40 p-3 text-amber-200">{notice}</p>}
 <p className="text-sm text-[#c7bba7]">Your name and branding appear at the top of your quotes and invoices. Changes apply to new documents and drafts, not previously finalized documents.</p>
 <Field name="business_name" label="Business or trading name" value={s.business_name||profile?.name||''} required maxLength={140}/>
 <Field name="business_address" label="Business address" value={s.business_address||profile?.location||''} multiline maxLength={500}/>
 <div className="grid gap-3 sm:grid-cols-2"><Field name="business_phone" label="Phone" value={s.business_phone||profile?.phone||''} type="tel" maxLength={50}/><Field name="business_email" label="Email" value={s.business_email||profile?.email||''} type="email" maxLength={254}/></div>
 <div className="rounded-xl border border-white/15 p-4 space-y-3"><h2 className="font-bold">Branding</h2>{s.logo_data&&<img src={s.logo_data} alt="Current business logo" className="max-h-24 max-w-full rounded bg-white object-contain p-2"/>}
 <label className="block text-sm">Business logo (PNG or JPEG, max 200 KB)<input name="logo" type="file" accept="image/png,image/jpeg" className={input}/></label>
 {s.logo_data&&<label className="flex items-center gap-2"><input type="checkbox" name="remove_logo"/> Remove current logo</label>}
 <label className="block text-sm">Document accent colour<input type="color" name="accent_color" defaultValue={s.accent_color||'#D5B146'} className={input+' h-12'}/></label></div>
 <div className="grid gap-3 sm:grid-cols-2"><Field name="registration_number" label="Company registration (optional)" value={s.registration_number||''} maxLength={80}/><Field name="vat_number" label="VAT registration number (optional)" value={s.vat_number||''} maxLength={80}/></div>
 <p className="text-xs text-[#bdb5a8]">VAT numbers are not verified; these documents do not calculate VAT or claim tax-invoice status.</p>
 <h2 className="font-bold">Document numbering</h2><div className="grid gap-3 sm:grid-cols-2"><Field name="quote_prefix" label="Quotation prefix" value={s.quote_prefix||'Q'} required maxLength={12}/><Field name="invoice_prefix" label="Invoice prefix" value={s.invoice_prefix||'INV'} required maxLength={12}/></div><p className="text-xs text-[#bdb5a8]">Use letters and numbers, e.g. ABCQ. SCP automatically allocates unique numbers such as ABCQ-00001. You can choose a custom number per document.</p>
 <Field name="quote_terms" label="Default quotation terms" value={s.quote_terms||''} multiline maxLength={2000}/><Field name="invoice_terms" label="Default invoice terms" value={s.invoice_terms||''} multiline maxLength={2000}/>
 <Field name="payment_instructions" label="Payment instructions (shown on invoices)" value={s.payment_instructions||''} multiline maxLength={1000} placeholder="Your business payment details or instructions"/><p className="text-xs text-[#bdb5a8]">These details are supplied by you. SCP does not verify bank accounts or collect payments through this document.</p>
 <button className={primary}>Save business settings</button></form>}</Editor>;
}