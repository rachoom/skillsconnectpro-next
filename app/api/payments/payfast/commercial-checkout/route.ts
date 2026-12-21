import {NextResponse} from 'next/server';
import {randomUUID} from 'node:crypto';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {readBoundedJson,publicRequestError,enforcePublicRequestLimit} from '@/services/publicRequestGuard';
import {commercialPlans} from '@/services/intelligence/commercialPolicy.mjs';
import {commercialSandboxConfig} from '@/services/payments/commercialSandbox';
import {normalisePayfastFields,payfastSignature} from '@/services/payments/payfast';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){
 try{
  const config=commercialSandboxConfig();
  if(!config)return NextResponse.json({error:'Recurring commercial checkout is not yet released.'},{status:503,headers});
  if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid request origin.'},{status:403,headers});
  const limited=await enforcePublicRequestLimit(request,'commercial_sandbox_checkout',5);if(limited)return limited;
  const {supabase,user}=await getAuthenticatedAccount();
  if(!user?.email)return NextResponse.json({error:'Sign in with a confirmed account.'},{status:401,headers});
  const body=await readBoundedJson(request,3000);
  const plan=commercialPlans.find(p=>p.code===body.plan);
  if(!plan||!['personal_gold_monthly','property_essential','property_gold','property_executive'].includes(plan.code))return NextResponse.json({error:'Invalid subscription.'},{status:400,headers});
  const property=plan.code.startsWith('property_');
  let subject=user.id;
  if(property){
   if(typeof body.organisationId!=='string'||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(body.organisationId))return NextResponse.json({error:'Select your property organisation.'},{status:400,headers});
   const m=await supabase.from('business_memberships').select('role').eq('organisation_id',body.organisationId).eq('user_id',user.id).maybeSingle();
   if(m.error||m.data?.role!=='owner')return NextResponse.json({error:'Organisation owner permission required.'},{status:403,headers});
   subject=body.organisationId;
  }
  const ref=randomUUID(),amount=(plan.priceCents/100).toFixed(2),name=String(user.name||'').trim().split(/\s+/);
  const {error}=await getSupabaseAdmin().from('scp_recurring_contracts').insert({reference:ref,buyer_id:user.id,subject_type:property?'property':'account',subject_id:subject,plan_code:plan.code,amount_cents:plan.priceCents});
  if(error?.code==='23505')return NextResponse.json({error:'You already have an open subscription checkout or contract.'},{status:409,headers});
  if(error)throw Error('Could not create subscription');
  const fields=normalisePayfastFields({merchant_id:config.merchantId,merchant_key:config.merchantKey,return_url:config.baseUrl+'/commercial-subscriptions?returned=1',cancel_url:config.baseUrl+'/commercial-subscriptions?cancelled=1',notify_url:config.baseUrl+'/api/payments/payfast/commercial-itn',name_first:name[0]||'SCP',name_last:name.slice(1).join(' ')||'Customer',email_address:user.email,m_payment_id:ref,amount,item_name:'SCP '+plan.code.replaceAll('_',' '),item_description:'Monthly sandbox subscription',custom_str1:user.id,custom_str2:plan.code,custom_str3:'commercial_sandbox',subscription_type:1,recurring_amount:amount,frequency:3,cycles:0});
  return NextResponse.json({paymentUrl:config.processUrl,fields:{...fields,signature:payfastSignature(fields,config.passphrase)}},{headers});
 }catch(e){return publicRequestError(e)??NextResponse.json({error:'Could not start sandbox subscription.'},{status:503,headers});}
}
