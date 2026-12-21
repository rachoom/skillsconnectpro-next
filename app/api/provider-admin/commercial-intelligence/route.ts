import {NextResponse} from 'next/server';
import {requireProviderAdmin} from '@/services/providerAdminSession';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){
 try{
 requireProviderAdmin(request);
 const db=getSupabaseAdmin(),now=new Date().toISOString(),month=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit'}).formatToParts(new Date(now)).filter(p=>p.type==='year'||p.type==='month').map(p=>p.value).join('-')+'-01';
 const active=(table:string)=>db.from(table).select('id',{count:'exact',head:true}).in('status',['active','trial']).lte('starts_at',now).or('ends_at.is.null,ends_at.gt.'+now);
 const [provider,customer,ai,entitlements]=await Promise.all([
 active('subscription_entitlements').eq('subject_type','provider'),
 active('account_subscriptions'),
 db.from('ai_usage_months').select('reserved_cents,settled_cents').eq('month_start',month).maybeSingle(),
 db.from('subscription_entitlements').select('plan_code,qualified_leads_used,qualified_leads_limit').eq('subject_type','provider').in('status',['active','trial']).lte('starts_at',now).or('ends_at.is.null,ends_at.gt.'+now).limit(1000)
 ]);
 if([provider,customer,ai,entitlements].some(r=>r.error)||provider.count===null||customer.count===null||provider.count!==(entitlements.data??[]).length)throw Error('Commercial records unavailable');
 async function payments(table:string){
 const rows:{processor_status:string;amount_cents:number;currency:string}[]=[];
 for(let n=0;n<=50000;n+=500){
 const {data,error}=await db.from(table).select('processor_status,amount_cents,currency').order('m_payment_id').range(n,n+499);
 if(error)throw error;rows.push(...(data??[]));if(rows.length>50000)throw Error('Report limit');if((data??[]).length<500)break;
 }
 const zar=rows.filter(r=>r.currency==='ZAR');
 const complete=zar.filter(r=>r.processor_status==='COMPLETE'),initiated=zar.filter(r=>r.processor_status==='INITIATED');
 return {total:rows.length,complete:complete.length,initiated:initiated.length,other:rows.length-complete.length-initiated.length,completeCents:complete.reduce((n,r)=>n+Number(r.amount_cents),0),initiatedCents:initiated.reduce((n,r)=>n+Number(r.amount_cents),0)};
 }
 const [providerPayments,customerPayments]=await Promise.all([payments('payment_transactions'),payments('customer_payment_transactions')]);
 const raw=Number(process.env.AI_MONTHLY_BUDGET_CENTS||50000),budget=Number.isFinite(raw)?Math.max(100,Math.min(50000,Math.round(raw))):50000;
 const reconciliation=await db.rpc('scp_commercial_reconciliation');
 // The independent reconciliation panel reports its own schema/data errors;
 // budget and checkout visibility must not disappear when it is unavailable.
 const plans=entitlements.data??[];
 return NextResponse.json({checkedAt:now,paymentEventReconciliation:reconciliation.error?null:reconciliation.data,providerPayments,customerPayments,activeProviderEntitlements:provider.count,activeCustomerSubscriptions:customer.count,planCounts:Object.entries(plans.reduce<Record<string,number>>((a,p)=>(a[p.plan_code]=(a[p.plan_code]||0)+1,a),{})),ai:{month,budget,settled:ai.data?.settled_cents??0,reserved:ai.data?.reserved_cents??0,guardEnabled:process.env.AI_USAGE_GUARD_ENABLED!=='false'}},{headers});
 }catch(e){if(e instanceof Error&&e.name==='UnauthorisedError')return NextResponse.json({error:'Unauthorised.'},{status:401,headers});console.error('Commercial report unavailable',e);return NextResponse.json({error:'Commercial records temporarily unavailable.'},{status:503,headers});}
}
