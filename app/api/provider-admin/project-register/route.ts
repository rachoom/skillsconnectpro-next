import {NextResponse} from 'next/server';
import {requireProviderAdmin} from '@/services/providerAdminSession';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {readBoundedJson,publicRequestError} from '@/services/publicRequestGuard';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
const validId=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export async function GET(request:Request){
 try{
 requireProviderAdmin(request);
 const params=new URL(request.url).searchParams, raw=Number(params.get('page')||0);
 const page=Number.isInteger(raw)&&raw>=0?Math.min(raw,10000):0,filter=params.get('filter')||'all',size=20;
 const db=getSupabaseAdmin();
 let q=db.from('projects').select('id,title,category,status,created_at',{count:'exact'});
 if(filter==='completed')q=q.eq('status','completed');
 const {data,error,count}=await q.order('created_at',{ascending:false}).order('id').range(page*size,page*size+size-1);
 if(error||count===null)throw Error('Project register unavailable');
 const ids=(data??[]).map(p=>p.id);
 const reviews=ids.length?await db.from('admin_project_reviews').select('project_id,classification,fulfilment_verified,review_note,reviewed_at').in('project_id',ids):{data:[],error:null};
 if(reviews.error)throw reviews.error;
 const byId=new Map((reviews.data??[]).map(r=>[r.project_id,r]));
 return json({rows:(data??[]).map(p=>({...p,review:byId.get(p.id)||null})),total:count,page,size});
 }catch(e){if(e instanceof Error&&e.name==='UnauthorisedError')return json({error:'Unauthorised.'},401);console.error('Project register unavailable',e);return json({error:'Unable to load project register.'},503);}
}
export async function POST(request:Request){
 try{
 requireProviderAdmin(request);
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Invalid request origin.'},403);
 const b=await readBoundedJson(request,4000),id=typeof b.projectId==='string'?b.projectId:'';
 const classification=typeof b.classification==='string'?b.classification:'';
 const note=typeof b.note==='string'?b.note.trim():'';
 if(!validId(id)||!['genuine','test','demo','unclassified'].includes(classification)||typeof b.verified!=='boolean'||note.length<10||note.length>500)return json({error:'Select a classification and enter a reason of 10–500 characters.'},400);
 const db=getSupabaseAdmin();
 const {data:p,error}=await db.from('projects').select('id,status').eq('id',id).maybeSingle();
 if(error)throw error;if(!p)return json({error:'Project not found.'},404);
 if(b.verified&&(classification!=='genuine'||p.status!=='completed'))return json({error:'Only genuine completed projects may be verified as fulfilled.'},409);
 const {error:saveError}=await db.from('admin_project_reviews').upsert({project_id:id,classification,fulfilment_verified:b.verified,review_note:note,reviewed_at:new Date().toISOString()},{onConflict:'project_id'});
 if(saveError)throw saveError;
 return json({saved:true});
 }catch(e){if(e instanceof Error&&e.name==='UnauthorisedError')return json({error:'Unauthorised.'},401);return publicRequestError(e)||json({error:'Unable to save review.'},503);}
}
