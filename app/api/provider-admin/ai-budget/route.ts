import {NextResponse} from 'next/server';
import {requireProviderAdmin} from '@/services/providerAdminSession';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {readBoundedJson,publicRequestError} from '@/services/publicRequestGuard';
import {configuredBudget,monthInSouthAfrica,budgetStatus,budgetRequestCents,hardBudgetCents} from '@/services/intelligence/budgetPolicy.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){
 try{
  requireProviderAdmin(request);
  const db=getSupabaseAdmin(),month=monthInSouthAfrica(),budget=configuredBudget(process.env.AI_MONTHLY_BUDGET_CENTS);
  const [usage,alerts,requests]=await Promise.all([
   db.from('ai_usage_months').select('settled_cents,reserved_cents').eq('month_start',month).maybeSingle(),
   db.from('scp_ai_budget_alerts').select('threshold,created_at,spent_cents,budget_cents').eq('month_start',month).order('threshold',{ascending:false}),
   db.from('scp_ai_budget_requests').select('id,requested_cents,reason,status,created_at').eq('month_start',month).order('created_at',{ascending:false}).limit(10),
  ]);
  if(usage.error||alerts.error||requests.error)throw Error('Budget records unavailable');
  const settled=usage.data?.settled_cents??0,reserved=usage.data?.reserved_cents??0;
  return NextResponse.json({month,budget,ceiling:hardBudgetCents,settled,reserved,...budgetStatus(settled,reserved,budget),alerts:alerts.data,requests:requests.data},{headers});
 }catch(e){return NextResponse.json({error:e instanceof Error&&e.name==='UnauthorisedError'?'Unauthorised.':'Budget records unavailable.'},{status:e instanceof Error&&e.name==='UnauthorisedError'?401:503,headers});}
}
export async function POST(request:Request){
 try{
  requireProviderAdmin(request);
  const origin=request.headers.get('origin');
  if(!origin||origin!==new URL(request.url).origin)return NextResponse.json({error:'Invalid request origin.'},{status:403,headers});
  const body=await readBoundedJson(request,2000);
  const reason=typeof body.reason==='string'?body.reason.trim():'';
  let cents:number;
  try{cents=budgetRequestCents(body.requestedBudget,configuredBudget(process.env.AI_MONTHLY_BUDGET_CENTS));}
  catch{return NextResponse.json({error:'Enter a proposed budget greater than the current limit.'},{status:400,headers});}
  if(reason.length<5||reason.length>500)return NextResponse.json({error:'Provide the reason for the proposed increase.'},{status:400,headers});
  const {error}=await getSupabaseAdmin().from('scp_ai_budget_requests').insert({month_start:monthInSouthAfrica(),requested_cents:cents,reason});
  if(error?.code==='23505')return NextResponse.json({error:'A budget increase is already awaiting review this month.'},{status:409,headers});
  if(error)throw Error('Budget request could not be saved.');
  return NextResponse.json({ok:true,message:'Increase requested for review. The current limit is unchanged.'},{status:201,headers});
 }catch(e){return publicRequestError(e)??NextResponse.json({error:e instanceof Error&&e.name==='UnauthorisedError'?'Unauthorised.':'Budget request unavailable.'},{status:e instanceof Error&&e.name==='UnauthorisedError'?401:503,headers});}
}
