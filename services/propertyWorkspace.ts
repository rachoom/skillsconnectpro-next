import {withVisitDays} from './repairVisits.mjs';
import {readById} from './recordPages.mjs';
import {getAuthenticatedAccount} from './supabase/server';
export type Row={id:string;[key:string]:any}; // eslint-disable-line @typescript-eslint/no-explicit-any
export type PropertyData={workspace:Row;role:string;sites:Row[];units:Row[];tenants:Row[];tenancies:Row[];ledger:Row[];meters:Row[];readings:Row[];expenses:Row[];requests:Row[];quotes:Row[];documents:Row[];audit:Row[];contractors?:Row[];bookings?:Row[]};
export async function loadPropertyWorkspace(org:string,extended=false):Promise<{data?:PropertyData;error?:string;status:number}>{
 const {supabase,user}=await getAuthenticatedAccount();if(!user)return {error:'Please sign in.',status:401};
 const [m,w]=await Promise.all([supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle(),supabase.from('pm_workspaces').select('*').eq('organisation_id',org).maybeSingle()]);
 if(w.error)return {error:'Property Management is being prepared.',status:503};
 if(!m.data||!['owner','manager','finance','viewer'].includes(m.data.role)||!w.data?.modules.includes('property'))return {error:'Property Management is not active for this account.',status:403};
 async function read(table:string,module='property'):Promise<Row[]>{
  if(!w.data.modules.includes(module))return [];
  const result=await readById(()=>supabase.from(table).select('*').eq('organisation_id',org));
  if(result.error || !result.data)throw Error('Records unavailable.');
  return result.data;
 }
 async function visits(){
   const result=await readById(()=>supabase.from('business_bookings')
     .select('id,request_id,status,starts_at').eq('organisation_id',org).eq('status','confirmed'));
   if(result.error)throw result.error;
   return result.data;
 }
 try{const [sites,units,tenants,tenancies,ledger,meters,readings,expenses,requests,quotes,documents,audit,bookings]=await Promise.all([read('business_sites'),read('pm_units'),read('pm_tenants'),read('pm_tenancies'),read('pm_ledger','rent'),read('pm_meters','utilities'),read('pm_readings','utilities'),read('pm_expenses','expenses'),read('business_requests'),read('business_quotes'),read('pm_documents','documents'),read('pm_audit'),visits()]);let extension:{}={};if(extended&&['owner','manager'].includes(m.data.role)){
 const [c,b]=await Promise.all([readById(()=>supabase.from('business_contractors').select('id,display_name,trade').eq('organisation_id',org)),readById(()=>supabase.from('business_bookings').select('id,request_id,contractor_id,status,starts_at').eq('organisation_id',org))]);
 if(c.error||b.error)throw Error('Contractor records unavailable');
 extension={contractors:c.data,bookings:b.data};
 }return {data:{workspace:w.data as Row,role:m.data.role,sites,units,tenants,tenancies,ledger,meters,readings,expenses,requests:withVisitDays(requests,bookings),quotes,documents,audit,...extension},status:200};}catch{return {error:'Unable to load the complete portfolio. Please try again.',status:503};}
}
