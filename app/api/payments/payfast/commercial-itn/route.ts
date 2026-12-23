import {NextResponse} from 'next/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {commercialSandboxConfig} from '@/services/payments/commercialSandbox';
import {payfastSignature,secureEqualHex} from '@/services/payments/payfast';
export const dynamic='force-dynamic';
const decimal=(s:string|undefined)=>typeof s==='string'&&/^-?\d{1,9}(\.\d{1,2})?$/.test(s)?Math.round(Number(s)*100):NaN;
export async function POST(request:Request){
 try{
  const config=commercialSandboxConfig();
  if(!config)return new NextResponse('Unavailable',{status:503});
  const raw=await request.text();if(raw.length>16000)return new NextResponse('Payload too large',{status:413});
  const params=new URLSearchParams(raw),fields:Record<string,string>=Object.create(null),seen=new Set<string>();
  for(const [k,v] of params){if(seen.has(k))return new NextResponse('Duplicate field',{status:400});seen.add(k);if(k!=='signature')fields[k]=v;}
  if(fields.merchant_id!==config.merchantId||!secureEqualHex(params.get('signature'),payfastSignature(fields,config.passphrase)))return new NextResponse('Invalid notification',{status:400});
  const validation=await fetch(config.validateUrl,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:raw,cache:'no-store',signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!validation.ok||(await validation.text()).trim()!=='VALID')return new NextResponse('Invalid notification',{status:400});
  const status=String(fields.payment_status||'').toUpperCase();
  if(!['COMPLETE','FAILED','CANCELLED'].includes(status)||!fields.pf_payment_id||!fields.m_payment_id)return new NextResponse('Invalid event',{status:400});
  const gross=decimal(fields.amount_gross??(status==='COMPLETE'?undefined:'0')),fee=Math.abs(decimal(fields.amount_fee??(status==='COMPLETE'?undefined:'0'))),net=decimal(fields.amount_net??(status==='COMPLETE'?undefined:'0'));
  if(![gross,fee,net].every(Number.isSafeInteger)||gross<0||net!==gross-fee)return new NextResponse('Invalid amounts',{status:400});
  const {error}=await getSupabaseAdmin().rpc('scp_apply_recurring_sandbox_payment',{p_reference:fields.m_payment_id,p_processor_ref:fields.pf_payment_id,p_status:status,p_gross:gross,p_fee:fee,p_net:net,p_token:fields.token||null});
  if(error)return new NextResponse('Payment processing failed',{status:['22023','P0002','22P02'].includes(error.code)?400:503});
  return new NextResponse('OK');
 }catch{return new NextResponse('Notification unavailable',{status:503});}
}
