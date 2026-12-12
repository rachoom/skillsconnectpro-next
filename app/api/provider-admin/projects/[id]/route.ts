import { NextResponse } from 'next/server';
import { requireProviderAdmin } from '@/services/providerAdminSession';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { readBoundedJson,publicRequestError } from '@/services/publicRequestGuard';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
const valid=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){
 try{
 requireProviderAdmin(request);const {id}=await params;if(!valid(id))return json({error:'Invalid project reference.'},400);
 const db=getSupabaseAdmin();
 const {data:p,error}=await db.from('projects').select('id,title,customer_description,category,urgency,status,location_text,guest_name,guest_phone,guest_email,customer_id,created_at,updated_at,response_target_at').eq('id',id).maybeSingle();
 if(error)throw error;if(!p)return json({error:'Project not found.'},404);
 const [invites,replies,matches,events,profile]=await Promise.all([
 db.from('lead_invitations').select('id,provider_id,status,created_at,delivered_at,response_deadline,failure_reason').eq('project_id',id).order('created_at',{ascending:false}).limit(100),
 db.from('provider_responses').select('id,provider_id,response_type,provider_message,arrival_window_start,arrival_window_end,valid_until,created_at').eq('project_id',id).order('created_at',{ascending:false}).limit(100),
 db.from('project_matches').select('id,provider_id,status,selected_at,contact_released_at,completion_reported_at').eq('project_id',id).limit(100),
 db.from('project_status_events').select('id,event_type,actor_type,message,created_at').eq('project_id',id).order('created_at',{ascending:false}).limit(50),
 p.customer_id?db.from('profiles').select('display_name,phone').eq('id',p.customer_id).maybeSingle():Promise.resolve({data:null,error:null})
 ]);
 if([invites,replies,matches,events,profile].some(x=>x.error))throw Error('Project history unavailable');
 const ids=Array.from(new Set([...(invites.data??[]),...(replies.data??[]),...(matches.data??[])].map(x=>x.provider_id)));
 const providers=ids.length?await db.from('artisans').select('id,name,first_name,last_name').in('id',ids):{data:[],error:null};
 if(providers.error)throw providers.error;
 return json({project:{...p,guest_name:p.guest_name||profile.data?.display_name,guest_phone:p.guest_phone||profile.data?.phone},invites:invites.data??[],replies:replies.data??[],matches:matches.data??[],events:events.data??[],providers:providers.data??[],canClose:['assessment_complete','matching','responses_received'].includes(p.status)&&!(matches.data??[]).some(x=>x.status!=='cancelled')});
 }catch(e){if(e instanceof Error&&e.name==='UnauthorisedError')return json({error:'Sign in as administrator.'},401);console.error('Admin case read failed',e);return json({error:'Unable to load project.'},503);}
}
export async function POST(request:Request,{params}:Context){
 try{
 requireProviderAdmin(request);
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Invalid request origin.'},403);
 const {id}=await params;if(!valid(id))return json({error:'Invalid project reference.'},400);
 const body=await readBoundedJson(request,4000);
 if(!['cancelled','unfulfilled'].includes(String(body.status))||typeof body.reason!=='string'||body.reason.trim().length<10||body.reason.trim().length>500||typeof body.expectedUpdatedAt!=='string'||!Number.isFinite(Date.parse(body.expectedUpdatedAt)))return json({error:'Choose a closure outcome and enter a reason of 10–500 characters.'},400);
 const {data,error}=await getSupabaseAdmin().rpc('scp_admin_close_unmatched_project',{p_project_id:id,p_expected_updated_at:body.expectedUpdatedAt,p_status:body.status,p_reason:body.reason.trim()});
 if(error){if(error.code==='40001')return json({error:'Project changed or has an active match. Refresh before closing.'},409);console.error('Admin closure failed',error);return json({error:'Closure could not be saved.'},503);}
 return json(data);
 }catch(e){if(e instanceof Error&&e.name==='UnauthorisedError')return json({error:'Sign in as administrator.'},401);return publicRequestError(e)||json({error:'Unable to close project.'},503);}
}
