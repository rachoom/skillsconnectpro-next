import '../../suite.css';
import {notFound} from 'next/navigation';
import {requireProviderBusinessAccount} from '@/services/providerBusinessAccess';
import {DocumentView} from '../../document-view';
import {normalizeIssuer,type DocumentModel} from '../../document-model';
export const dynamic='force-dynamic';
export default async function Invoice({params}:{params:Promise<{id:string}>}){
 const {id}=await params;if(!/^[0-9a-f-]{36}$/i.test(id))notFound();
 const {supabase,providerId}=await requireProviderBusinessAccount();
 const {data:i,error}=await supabase.from('provider_business_invoices').select('id,job_id,invoice_number,amount_cents,paid_cents,due_on,document_date,terms,issuer_snapshot').eq('provider_id',providerId).eq('id',id).maybeSingle();if(error||!i)notFound();
 const job=await supabase.from('provider_business_jobs').select('quote_id').eq('provider_id',providerId).eq('id',i.job_id).maybeSingle();if(job.error||!job.data)notFound();
 const q=await supabase.from('provider_business_quotes').select('title,description,customer_id,materials_cents,labour_cents,travel_cents').eq('provider_id',providerId).eq('id',job.data.quote_id).maybeSingle();if(q.error||!q.data)notFound();
 const customer=await supabase.from('provider_business_customers').select('name,email,phone,address').eq('provider_id',providerId).eq('id',q.data.customer_id).maybeSingle();if(customer.error||!customer.data)notFound();
 const outstanding=Math.max(0,Number(i.amount_cents)-Number(i.paid_cents));
 const model:DocumentModel={kind:'invoice',number:i.invoice_number,date:i.document_date,deadline:i.due_on,status:outstanding===0?'paid':Number(i.paid_cents)>0?'partially paid':'issued',issuer:normalizeIssuer(i.issuer_snapshot||{}),customer:customer.data,title:q.data.title,description:q.data.description||'',rows:[{label:'Materials',cents:Number(q.data.materials_cents)},{label:'Labour',cents:Number(q.data.labour_cents)},{label:'Transport',cents:Number(q.data.travel_cents)},{label:'Total invoiced',cents:Number(i.amount_cents)},{label:'Recorded payments',cents:Number(i.paid_cents)}],total:outstanding,totalLabel:'Outstanding balance',terms:i.terms};
 return <DocumentView model={model} controls={<p className="text-sm">This invoice has been issued. Record payments in Business Tools to update the outstanding balance. Share the PDF with your customer.</p>}/>;
}