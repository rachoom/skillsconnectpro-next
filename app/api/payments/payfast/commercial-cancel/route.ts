import {NextResponse} from 'next/server';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {readBoundedJson,publicRequestError} from '@/services/publicRequestGuard';
import {commercialSandboxConfig} from '@/services/payments/commercialSandbox';
import {cancelPayfastSubscription} from '@/services/payments/payfast';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){
 try{
  const config=commercialSandboxConfig();
  if(!config)return NextResponse.json({error:'Sandbox subscriptions unavailable.'},{status:503,headers});
  if(request.headers.get('origin')!==config.baseUrl||new URL(request.url).origin!==config.baseUrl)return NextResponse.json({error:'Invalid request origin.'},{status:403,headers});
  const {supabase,user}=await getAuthenticatedAccount();if(!user)return NextResponse.json({error:'Sign in required.'},{status:401,headers});
  const body=await readBoundedJson(request,1000);
  if(typeof body.reference!=='string')return NextResponse.json({error:'Select a subscription.'},{status:400,headers});
  const db=getSupabaseAdmin(),{data,error}=await db.from('scp_recurring_contracts').select('reference,buyer_id,subject_type,subject_id,status,processor_token').eq('reference',body.reference).maybeSingle();
  if(error||!data)return NextResponse.json({error:'Subscription not found.'},{status:404,headers});
  if(data.subject_type==='property'){
   const m=await supabase.from('business_memberships').select('role').eq('organisation_id',data.subject_id).eq('user_id',user.id).maybeSingle();
   if(m.error||m.data?.role!=='owner')return NextResponse.json({error:'Owner permission required.'},{status:403,headers});
  }else if(data.buyer_id!==user.id)return NextResponse.json({error:'Subscription not found.'},{status:404,headers});
  if(data.status==='cancelled')return NextResponse.json({ok:true},{headers});
  if(!data.processor_token)return NextResponse.json({error:'Processor confirmation unavailable. Verify the pending checkout with support.'},{status:409,headers});
  if(!await cancelPayfastSubscription(data.processor_token))return NextResponse.json({error:'PayFast did not confirm cancellation.'},{status:502,headers});
  const result=await db.from('scp_recurring_contracts').update({status:'cancelled',updated_at:new Date().toISOString()}).eq('reference',data.reference);
  if(result.error)return NextResponse.json({error:'PayFast accepted cancellation; support must reconcile the local contract.'},{status:503,headers});
  return NextResponse.json({ok:true},{headers});
 }catch(e){return publicRequestError(e)??NextResponse.json({error:'Cancellation unavailable.'},{status:503,headers});}
}
