import {redirect} from 'next/navigation';
import Link from 'next/link';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {TenantPortal} from './tenant-portal';
import s from '../property/property.module.css';
export const dynamic='force-dynamic';

export default async function TenantPage({searchParams}:{searchParams:Promise<{org?:string;view?:string}>}){
 const {org,view}=await searchParams;
 const {supabase,user}=await getAuthenticatedAccount();
 if(!user){const query=new URLSearchParams();if(org)query.set('org',org);if(view==='preview')query.set('view','preview');redirect('/sign-in?next='+encodeURIComponent('/business/tenant'+(query.toString()?'?'+query.toString():'')));}
 if(!org)return <main className={s.page}><div className={s.shell}><div className={s.hero}><span className={s.kicker}>SCP Tenant Portal</span><h1>Open your tenant portal</h1><p>Use the private portal link supplied by your property manager.</p></div><Link href="/">Home →</Link></div></main>;
 // A normal tenant session always uses the existing tenancy-scoped, authenticated RPC.
 if(view!=='preview'){
  const r=await supabase.rpc('pm_tenant_snapshot',{p_org:org});
  if(!r.error&&r.data){
   const notices=await supabase.from('pm_notices').select('id,body,created_at').eq('organisation_id',org).order('created_at',{ascending:false});
   return <TenantPortal org={org} data={{...r.data,notices:notices.data||[]}}/>;
  }
 }
 // Business members may preview their own workspace only, with no tenant records or mutation authority.
 const member=await supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle();
 if(!member.error&&member.data&&['owner','manager','finance','viewer'].includes(member.data.role)){
  const w=await supabase.from('pm_workspaces').select('display_name,contact_email,contact_phone,accent,modules').eq('organisation_id',org).maybeSingle();
  if(!w.error&&w.data?.modules?.includes('property')){
   const enabled=w.data.modules.includes('tenant_portal');
   return <TenantPortal org={org} preview tenantEnabled={enabled} data={{
    workspace:{name:w.data.display_name,email:w.data.contact_email,phone:w.data.contact_phone,accent:w.data.accent,modules:['property','rent','documents','tenant_portal']},
    tenancies:[{id:'preview-tenancy',unit_name:'Sample apartment · Unit 12',starts_on:'2026-01-01',ends_on:null,due_day:1}],
    ledger:[],requests:[{id:'preview-request',title:'Kitchen tap leaking · sample',status:'submitted'}],documents:[{id:'preview-document',label:'Sample lease agreement'}],notices:[{id:'preview-notice',body:'Example: scheduled building maintenance next week.'}]
   }}/>;
  }
 }
 return <main className={s.page} data-workspace-shell><div className={s.shell}><div className={s.hero}><span className={s.kicker}>SCP Tenant Portal</span><h1>Tenant access is not active</h1><p>Ask your property manager to link your verified account to your tenancy. This protects the privacy of your rental records.</p></div><div className={s.actions}><Link className={s.primary} href="/">Return home</Link><Link href="/business/property">Property Management →</Link></div></div></main>;
}
