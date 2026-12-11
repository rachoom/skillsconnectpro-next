import { NextResponse } from 'next/server';
import { requireProviderAdmin } from '@/services/providerAdminSession';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { marketplaceInterventions } from '@/services/marketplace/marketplaceInterventions.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
async function pages<T>(load:(a:number,b:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>):Promise<T[]>{
 const out:T[]=[];for(let n=0;n<=10000;n+=500){const {data,error}=await load(n,n+499);if(error)throw new Error(error.message);const batch=data??[];out.push(...batch);if(out.length>10000)throw new Error('Report limit reached');if(batch.length<500)return out;}throw new Error('Report limit reached');
}
export async function GET(request:Request){
 try{
  requireProviderAdmin(request);
  const db=getSupabaseAdmin(),now=Date.now();
  const p=await pages<Parameters<typeof marketplaceInterventions>[0][number]>((a,b)=>db.from('projects').select('id,title,category,location_text,status,urgency,created_at,updated_at,response_target_at').in('status',['assessment_complete','matching','responses_received','provider_selected','contact_released','in_progress']).order('id').range(a,b));
  const invites:Parameters<typeof marketplaceInterventions>[1]=[],replies:Parameters<typeof marketplaceInterventions>[2]=[],matches:Parameters<typeof marketplaceInterventions>[3]=[];
  for(let n=0;n<p.length;n+=100){
   const ids=p.slice(n,n+100).map(x=>x.id);
   const [i,r,m]=await Promise.all([
    pages<(typeof invites)[number]>((a,b)=>db.from('lead_invitations').select('project_id,status,delivered_at,viewed_at,response_deadline').in('project_id',ids).order('id').range(a,b)),
    pages<(typeof replies)[number]>((a,b)=>db.from('provider_responses').select('project_id,response_type,valid_until,arrival_window_end').in('project_id',ids).order('id').range(a,b)),
    pages<(typeof matches)[number]>((a,b)=>db.from('project_matches').select('project_id,status,selected_at,contact_released_at,completion_reported_at').in('project_id',ids).order('id').range(a,b)),
   ]);invites.push(...i);replies.push(...r);matches.push(...m);
  }
  return NextResponse.json({...marketplaceInterventions(p,invites,replies,matches,now),checkedAt:new Date(now).toISOString()},{headers});
 }catch(e){if(e instanceof Error&&e.name==='UnauthorisedError')return NextResponse.json({error:'Unauthorised.'},{status:401,headers});console.error('Intervention report failed',e);return NextResponse.json({error:'Intervention report temporarily unavailable.'},{status:503,headers});}
}
