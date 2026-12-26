'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireProviderBusinessAccount } from '@/services/providerBusinessAccess';

const path = '/artisan-business/tools';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Notice = 'customer-added' | 'quote-added' | 'job-added' | 'job-finished' | 'invoice-added' | 'payment-added'
  | 'duplicate-number' | 'invalid-input' | 'save-failed' | 'not-available' | 'amount-too-high';

function field(data: FormData, name: string, max = 250): string {
  return String(data.get(name) ?? '').trim().slice(0, max + 1);
}
function money(value: string): number | null {
  // Exact cents; no floating-point money calculations.
  if (!/^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$/.test(value)) return null;
  const [r, c = ''] = value.split('.');
  const cents = Number(r) * 100 + Number(c.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}
function done(message: Notice): never {
  revalidatePath(path);
  const section: Partial<Record<Notice,string>> = {
    'customer-added':'customers','quote-added':'quotes','job-added':'jobs','job-finished':'jobs',
    'invoice-added':'invoices','payment-added':'invoices',
  };
  redirect(path + '?notice=' + message + (section[message] ? '#' + section[message] : ''));
}
function validId(id: string) { return uuid.test(id); }
function documentFields(data: FormData, key: 'quote_number'|'invoice_number', deadline: 'valid_until'|'due_on') {
  const number = field(data,key,60), date=field(data,'document_date',10), until=field(data,deadline,10);
  const terms=field(data,'terms',2000);
  if ((number && !/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,59}$/.test(number)) || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) || (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) || (date && until && until<date) || terms.length>2000) done('invalid-input');
  return {[key]:number || null, document_date:date||null, [deadline]:until||null, terms:data.has('terms')?terms:null};
}
function settingsDone(notice:string):never {revalidatePath(path);redirect(path+'/settings?notice='+notice);}
export async function saveProviderDocumentSettings(data:FormData) {
  const {supabase,providerId}=await requireProviderBusinessAccount();
  const limits={business_name:140,business_address:500,business_email:254,business_phone:50,registration_number:80,vat_number:80,payment_instructions:1000,quote_terms:2000,invoice_terms:2000,quote_prefix:12,invoice_prefix:12,accent_color:7} as const;
  const details:Record<string,string>={};
  for(const [key,max] of Object.entries(limits)){const value=field(data,key,max);if(value.length>max)settingsDone('invalid');details[key]=value;}
  details.quote_prefix=details.quote_prefix.toUpperCase();details.invoice_prefix=details.invoice_prefix.toUpperCase();
  if(!details.business_name || !/^[A-Z0-9]{1,12}$/.test(details.quote_prefix)|| !/^[A-Z0-9]{1,12}$/.test(details.invoice_prefix)|| !/^#[0-9A-Fa-f]{6}$/.test(details.accent_color)|| (details.business_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.business_email)))settingsDone('invalid');
  const logo=data.get('logo');
  if(logo instanceof File && logo.size>0){
    if(logo.size>200*1024|| !['image/jpeg','image/png'].includes(logo.type)) settingsDone('logo');
    const bytes=Buffer.from(await logo.arrayBuffer());
    const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if((logo.type==='image/png'&&!png)||(logo.type==='image/jpeg'&&!jpg))settingsDone('logo');
    details.logo_data='data:'+logo.type+';base64,'+bytes.toString('base64');
  } else if(data.get('remove_logo')==='on')details.logo_data='';
  const existing=await supabase.from('provider_business_document_settings').select('provider_id').eq('provider_id',providerId).maybeSingle();
  if(existing.error)settingsDone('failed');
  const result=existing.data?await supabase.from('provider_business_document_settings').update({...details,updated_at:new Date().toISOString()}).eq('provider_id',providerId):await supabase.from('provider_business_document_settings').insert({provider_id:providerId,...details});
  if(result.error)settingsDone('failed');settingsDone('saved');
}
export async function updateProviderQuote(data:FormData) {
  const {supabase,providerId}=await requireProviderBusinessAccount();
  const id=field(data,'quote_id',36),title=field(data,'title',160),description=field(data,'description',4000);
  const materials=money(field(data,'materials',24)),labour=money(field(data,'labour',24)),travel=money(field(data,'travel',24));
  const details=documentFields(data,'quote_number','valid_until');
  if(!validId(id)||title.length<3||title.length>160||description.length>4000||materials===null||labour===null||travel===null||materials+labour+travel<=0||materials+labour+travel>100000000000||!details.document_date)done('invalid-input');
  const result=await supabase.from('provider_business_quotes').update({...details,title,description,materials_cents:materials,labour_cents:labour,travel_cents:travel}).eq('provider_id',providerId).eq('id',id).eq('status','draft').select('id').maybeSingle();
  if(result.error||!result.data) done(result.error?.code==='23505'?'duplicate-number':'not-available');
  revalidatePath(path);redirect(path+'/quote/'+id);
}
export async function finalizeProviderQuote(data:FormData) {
  const {supabase,providerId}=await requireProviderBusinessAccount();
  const id=field(data,'quote_id',36);if(!validId(id))done('invalid-input');
  const result=await supabase.from('provider_business_quotes').update({status:'sent'}).eq('provider_id',providerId).eq('id',id).eq('status','draft').select('id').maybeSingle();
  if(result.error||!result.data)done('not-available');
  revalidatePath(path);redirect(path+'/quote/'+id);
}
export async function copyProviderQuote(data:FormData) {
  const {supabase,providerId}=await requireProviderBusinessAccount();
  const id=field(data,'quote_id',36);if(!validId(id))done('invalid-input');
  const q=await supabase.from('provider_business_quotes').select('customer_id,title,description,materials_cents,labour_cents,travel_cents,terms').eq('provider_id',providerId).eq('id',id).maybeSingle();
  if(q.error||!q.data)done('not-available');
  const result=await supabase.from('provider_business_quotes').insert({provider_id:providerId,...q.data}).select('id').single();
  if(result.error||!result.data)done('save-failed');
  revalidatePath(path);redirect(path+'/quote/'+result.data.id+'/edit');
}

export async function addProviderCustomer(data: FormData) {
  const { supabase, providerId } = await requireProviderBusinessAccount();
  const name = field(data, 'name', 140);
  const phone = field(data, 'phone', 50);
  const email = field(data, 'email', 254);
  const address = field(data, 'address', 500);
  if (name.length < 2 || name.length > 140 || phone.length > 50 || email.length > 254
    || address.length > 500 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) done('invalid-input');
  const { error } = await supabase.from('provider_business_customers').insert({
    provider_id: providerId, name, phone, email, address,
  });
  if (error) done('save-failed');
  done('customer-added');
}

export async function addProviderQuote(data: FormData) {
  const { supabase, providerId } = await requireProviderBusinessAccount();
  const customerId = field(data, 'customer_id', 36);
  const title = field(data, 'title', 160);
  const description = field(data, 'description', 4000);
  const materials = money(field(data, 'materials', 24));
  const labour = money(field(data, 'labour', 24));
  const travel = money(field(data, 'travel', 24));
  if (!validId(customerId) || title.length < 3 || title.length > 160 || description.length > 4000
    || materials === null || labour === null || travel === null
    || materials + labour + travel <= 0 || materials + labour + travel > 100000000000) done('invalid-input');
  const { error } = await supabase.from('provider_business_quotes').insert({
    provider_id: providerId, customer_id: customerId, title, description, ...documentFields(data,'quote_number','valid_until'),
    materials_cents: materials, labour_cents: labour, travel_cents: travel,
  });
  if (error) done(error.code==='23505'?'duplicate-number':'save-failed');
  done('quote-added');
}

export async function acceptProviderQuote(data: FormData) {
  const { supabase, providerId } = await requireProviderBusinessAccount();
  const quoteId = field(data, 'quote_id', 36);
  const scheduledFor = field(data, 'scheduled_for', 10);
  if (!validId(quoteId) || (scheduledFor && !/^\d{4}-\d{2}-\d{2}$/.test(scheduledFor))) done('invalid-input');
  const { error } = await supabase.rpc('provider_business_accept_quote', {
    p_provider_id: providerId, p_quote_id: quoteId, p_scheduled_for: scheduledFor || null,
  });
  if (error) done(error.message?.includes('Quotation unavailable') ? 'not-available' : 'save-failed');
  done('job-added');
}

export async function completeProviderJob(data: FormData) {
  const { supabase, providerId } = await requireProviderBusinessAccount();
  const jobId = field(data, 'job_id', 36);
  if (!validId(jobId)) done('invalid-input');
  const { data: job, error } = await supabase.from('provider_business_jobs')
    .update({ status: 'completed', completed_at: new Date().toISOString() })
    .eq('provider_id', providerId).eq('id', jobId).in('status', ['planned','in_progress'])
    .select('id').maybeSingle();
  if (error || !job) done('not-available');
  done('job-finished');
}

export async function issueProviderInvoice(data: FormData) {
  const { supabase, providerId } = await requireProviderBusinessAccount();
  const jobId = field(data, 'job_id', 36);
  const dueOn = field(data, 'due_on', 10);
  if (!validId(jobId) || (dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(dueOn))) done('invalid-input');
  const { data: job, error } = await supabase.from('provider_business_jobs')
    .select('id,quote_id,status').eq('provider_id', providerId).eq('id', jobId).maybeSingle();
  if (error || job?.status !== 'completed') done('not-available');
  const quote = await supabase.from('provider_business_quotes')
    .select('total_cents').eq('provider_id', providerId).eq('id', job.quote_id).maybeSingle();
  const cents = Number(quote.data?.total_cents);
  if (quote.error || !Number.isSafeInteger(cents) || cents <= 0) done('save-failed');
  const details=documentFields(data,'invoice_number','due_on');
  const inserted = await supabase.from('provider_business_invoices').insert({
    provider_id: providerId, job_id: jobId, amount_cents: cents, ...details,
  }).select('id').single();
  if(inserted.error||!inserted.data){
    const existing=await supabase.from('provider_business_invoices').select('id').eq('provider_id',providerId).eq('job_id',jobId).maybeSingle();
    if(existing.data)redirect(path+'/invoice/'+existing.data.id);
    done(inserted.error?.code==='23505'?'duplicate-number':'save-failed');
  }
  revalidatePath(path);redirect(path+'/invoice/'+inserted.data.id);
}

export async function recordProviderPayment(data: FormData) {
  const { supabase, providerId } = await requireProviderBusinessAccount();
  const invoiceId = field(data, 'invoice_id', 36);
  const paymentId = field(data, 'payment_id', 36);
  const amount = money(field(data, 'amount', 24));
  const method = field(data, 'method', 24);
  const reference = field(data, 'reference', 140);
  const receivedOn = field(data, 'received_on', 10);
  if (!validId(invoiceId) || !validId(paymentId) || amount === null || amount <= 0 || !['cash','bank_transfer','card','other'].includes(method)
    || reference.length > 140 || !/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)) done('invalid-input');
  const inserted = await supabase.from('provider_business_payments').insert({
    id: paymentId, provider_id: providerId, invoice_id: invoiceId,
    amount_cents: amount, method, reference, received_on: receivedOn,
  });
  if (inserted.error) {
    // A retry of the same form must not record the payment twice.
    const prior = await supabase.from('provider_business_payments')
      .select('invoice_id,amount_cents,method,reference,received_on').eq('provider_id', providerId).eq('id', paymentId).maybeSingle();
    if (!prior.error && prior.data && prior.data.invoice_id === invoiceId && Number(prior.data.amount_cents) === amount
      && prior.data.method === method && prior.data.reference === reference && prior.data.received_on === receivedOn) done('payment-added');
    done(inserted.error.message?.includes('exceeds outstanding') ? 'amount-too-high' : 'save-failed');
  }
  done('payment-added');
}
