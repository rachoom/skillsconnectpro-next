import Link from 'next/link';
import '../../suite.css';
import {notFound} from 'next/navigation';
import {requireProviderBusinessAccount} from '@/services/providerBusinessAccess';
import {getProviderBusinessDocumentIssuer} from '@/services/providerBusinessDocuments';
import {DocumentView} from '../../document-view';
import {normalizeIssuer,type DocumentModel} from '../../document-model';
import {finalizeProviderQuote,copyProviderQuote} from '../../actions';
import {primary,secondary} from '../../document-fields';
export const dynamic='force-dynamic';
export default async function Quote({params}:{params:Promise<{id:string}>}){
 const {id}=await params;if(!/^[0-9a-f-]{36}$/i.test(id))notFound();
 const {supabase,providerId}=await requireProviderBusinessAccount();
 const {data:q,error}=await supabase.from('provider_business_quotes').select('id,customer_id,title,description,materials_cents,labour_cents,travel_cents,total_cents,status,quote_number,document_date,valid_until,terms,issuer_snapshot').eq('provider_id',providerId).eq('id',id).maybeSingle();if(error||!q)notFound();
 const customer=await supabase.from('provider_business_customers').select('name,email,phone,address').eq('provider_id',providerId).eq('id',q.customer_id).maybeSingle();if(customer.error||!customer.data)notFound();
 let issuer=q.issuer_snapshot;
 if(!issuer){
 const [profile,settings]=await Promise.all([getProviderBusinessDocumentIssuer(providerId),supabase.from('provider_business_document_settings').select('*').eq('provider_id',providerId).maybeSingle()]);if(settings.error||!profile)notFound();
 const s=settings.data||{};issuer={...s,name:s.business_name||profile.name,address:s.business_address||profile.location,email:s.business_email||profile.email,phone:s.business_phone||profile.phone};
 }
 const model:DocumentModel={kind:'quotation',number:q.quote_number,date:q.document_date,deadline:q.valid_until,status:q.status,issuer:normalizeIssuer(issuer),customer:customer.data,title:q.title,description:q.description||'',rows:[{label:'Materials',cents:Number(q.materials_cents)},{label:'Labour',cents:Number(q.labour_cents)},{label:'Transport',cents:Number(q.travel_cents)}],total:Number(q.total_cents),totalLabel:'Total quoted',terms:q.terms};
 return <DocumentView model={model} controls={q.status==='draft'?<><p className="text-sm">Review your draft. Finalizing locks its number, date, terms and amount; it does not send anything to the customer.</p><div className="flex flex-wrap gap-2"><Link className={secondary} href={'/artisan-business/tools/quote/'+id+'/edit'}>Edit draft</Link><form action={finalizeProviderQuote}><input type="hidden" name="quote_id" value={id}/><button className={primary}>Finalize quotation</button></form></div></>:<><p className="text-sm">This quotation is locked. You can copy it to a new draft if the customer requests changes.</p><form action={copyProviderQuote}><input type="hidden" name="quote_id" value={id}/><button className={secondary}>Copy as new quotation</button></form></>}/>;
}