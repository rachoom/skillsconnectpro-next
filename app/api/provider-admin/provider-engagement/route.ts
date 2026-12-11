import { NextResponse } from 'next/server';
import { requireProviderAdmin } from '@/services/providerAdminSession';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { providerEngagement } from '@/services/marketplace/providerEngagement.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const PAGE=500,MAX=50000;
async function pages<T>(load:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>):Promise<T[]> {
  const rows:T[]=[];
  for(let start=0;start<=MAX;start+=PAGE){
    const {data,error}=await load(start,start+PAGE-1);
    if(error)throw new Error(error.message);
    const batch=data??[];
    rows.push(...batch);
    if(rows.length>MAX)throw new Error('Engagement report exceeds its safe record limit.');
    if(batch.length<PAGE)return rows;
  }
  throw new Error('Engagement report exceeds its safe record limit.');
}
export async function GET(request:Request){
  try{
    requireProviderAdmin(request);
    const db=getSupabaseAdmin(),now=Date.now(),since=new Date(now-90*86400000).toISOString(),end=new Date(now).toISOString();
    const [profiles,invites,replies,availability]=await Promise.all([
      pages<{id:number;name:string|null;first_name:string|null;last_name:string|null;category:string|null;location:string|null;is_claimed:boolean|null}>((a,b)=>db.from('artisans').select('id,name,first_name,last_name,category,location,is_claimed').eq('status','active').eq('approval_status','approved').order('id').range(a,b)),
      pages<{id:string;provider_id:number;status:string;created_at:string;delivered_at:string|null;viewed_at:string|null;sent_at:string|null;response_deadline:string|null}>((a,b)=>db.from('lead_invitations').select('id,provider_id,status,created_at,delivered_at,viewed_at,sent_at,response_deadline').gte('created_at',since).lte('created_at',end).order('id').range(a,b)),
      pages<{provider_id:number;lead_invitation_id:string;created_at:string}>((a,b)=>db.from('provider_responses').select('provider_id,lead_invitation_id,created_at').gte('created_at',since).lte('created_at',end).order('id').range(a,b)),
      pages<{provider_id:number;availability_status:string;available_until:string|null}>((a,b)=>db.from('provider_availability').select('provider_id,availability_status,available_until').order('provider_id').range(a,b)),
    ]);
    return NextResponse.json({...providerEngagement(profiles,invites,replies,availability,{since,now}),since,checkedAt:end},{headers});
  }catch(error){
    if(error instanceof Error&&error.name==='UnauthorisedError')return NextResponse.json({error:'Unauthorised.'},{status:401,headers});
    console.error('Provider engagement report unavailable',error);
    return NextResponse.json({error:'Provider engagement data unavailable. Please refresh.'},{status:503,headers});
  }
}
