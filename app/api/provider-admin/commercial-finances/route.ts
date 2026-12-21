import {NextResponse} from 'next/server';
import {requireProviderAdmin} from '@/services/providerAdminSession';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {readBoundedJson,publicRequestError} from '@/services/publicRequestGuard';
import {fields,moneyInput,calculateFinancialMonth,goalCents,goalDate} from '@/services/intelligence/financialReconciliation.mjs';
import {monthInSouthAfrica} from '@/services/intelligence/budgetPolicy.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){
 try{
  requireProviderAdmin(request);
  const db=getSupabaseAdmin();
  const [entries,usage]=await Promise.all([
   db.from('scp_commercial_monthly_reconciliations').select('*').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1000),
   db.from('ai_usage_months').select('month_start,settled_cents').limit(1000)
  ]);
  if(entries.error||usage.error||entries.data.length>=1000||usage.data.length>=1000)throw Error('Financial records unavailable');
  const ledger=new Map(usage.data.map(x=>[x.month_start,x.settled_cents]));
  const latest=new Map<string,(typeof entries.data)[number]>();
  for(const entry of entries.data)if(!latest.has(entry.month_start))latest.set(entry.month_start,entry);
  const months=[...latest.values()].sort((a,b)=>b.month_start.localeCompare(a.month_start)).map(x=>({month:x.month_start,reference:x.statement_reference,recordedAt:x.created_at,...calculateFinancialMonth(x,Number.isSafeInteger(ledger.get(x.month_start))?Number(ledger.get(x.month_start)):null)}));
  // Revenue is net collected, not checkout attempts, capital, or commitments.
  const cumulative=months.reduce((n,x)=>n+x.net,0);
  return NextResponse.json({months,cumulative,goalCents,goalDate},{headers});
 }catch(e){return NextResponse.json({error:e instanceof Error&&e.name==='UnauthorisedError'?'Unauthorised.':'Reconciled financial records unavailable.'},{headers,status:e instanceof Error&&e.name==='UnauthorisedError'?401:503});}
}
export async function POST(request:Request){
 try{
  requireProviderAdmin(request);
  if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid request origin.'},{status:403,headers});
  const body=await readBoundedJson(request,5000),month=String(body.month||''),reference=String(body.reference||'').trim();
  if(!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month)||month>monthInSouthAfrica()||reference.length<3||reference.length>300||body.confirmed!==true)return NextResponse.json({error:'Confirm the month, statement reference and independently checked figures.'},{status:400,headers});
  const values:Record<string,number>={};
  try{for(const field of fields)values[field+'_cents']=moneyInput(body[field]);}catch{return NextResponse.json({error:'Enter every financial figure in Rand, including explicit zeros.'},{status:400,headers});}
  const {error}=await getSupabaseAdmin().from('scp_commercial_monthly_reconciliations').insert({month_start:month,statement_reference:reference,...values});
  if(error)throw Error('Financial confirmation failed');
  return NextResponse.json({ok:true},{status:201,headers});
 }catch(e){return publicRequestError(e)??NextResponse.json({error:e instanceof Error&&e.name==='UnauthorisedError'?'Unauthorised.':'Unable to record statement.'},{headers,status:e instanceof Error&&e.name==='UnauthorisedError'?401:503});}
}
