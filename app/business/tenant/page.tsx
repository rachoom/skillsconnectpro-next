import {redirect} from 'next/navigation';
import Link from 'next/link';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {TenantPortal} from './tenant-portal';
import s from '../property/property.module.css';
export const dynamic='force-dynamic';

export default async function TenantPage({searchParams}:{searchParams:Promise<{org?:string;view?:string}>}){
 const {org,view}=await searchParams;
 const {supabase,user}=await getAuthenticatedAccount();
 const manage=view==='manage'||view==='preview'; // Older manager bookmarks lead to the real access-management screen.
 if(!user){const query=new URLSearchParams();if(org)query.set('org',org);if(manage)query.set('view','manage');redirect('/sign-in?next='+encodeURIComponent('/business/tenant'+(query.toString()?'?'+query.toString():'')));}
 if(!org||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(org)))return <main className={s.page}><div className={s.shell}><div className={s.hero}><span className={s.kicker}>SCP Tenant Portal</span><h1>Open your tenant portal</h1><p>Use the private portal link supplied by your property manager.</p></div><Link href="/">Home →</Link></div></main>;
 // A tenant session is scoped to its verified, linked account. Do not use staff-wide records here.
 if(!manage){
  const r=await supabase.rpc('pm_tenant_snapshot',{p_org:org});
  if(!r.error&&r.data){
   const tenancyIds=(r.data.tenancies||[]).map((t:{id:string})=>t.id);
   const notices=tenancyIds.length?await supabase.from('pm_notices').select('id,body,created_at').eq('organisation_id',org).in('tenancy_id',tenancyIds).order('created_at',{ascending:false}):null;
   return <TenantPortal org={org} data={{...r.data,notices:notices?.data||[]}}/>;
  }
 }
 // Staff can manage tenant access only within a property workspace they are authorised to view.
 const member=await supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle();
 if(!member.error&&member.data&&['owner','manager','finance','viewer'].includes(member.data.role)){
  const w=await supabase.from('pm_workspaces').select('display_name,modules').eq('organisation_id',org).maybeSingle();
  if(!w.error&&w.data?.modules?.includes('property')){
   const enabled=w.data.modules.includes('tenant_portal');
   const owner=member.data.role==='owner';
   const [tenants,linked]=await Promise.all([
    supabase.from('pm_tenants').select('id,name,status,user_id',{count:'exact'}).eq('organisation_id',org).order('name').limit(50),
    supabase.from('pm_tenants').select('id',{count:'exact',head:true}).eq('organisation_id',org).not('user_id','is',null),
   ]);
   const total=tenants.count??0;
   const linkedCount=linked.count??0;
   const problem=tenants.error||linked.error;
   return <main className={s.page} data-workspace-shell data-workspace-content tabIndex={-1}>
    <header className={s.header}><Link href={`/business/property?org=${org}`}>← Property Management</Link><Link href="/">Home</Link></header>
    <div className={s.shell}><div className={s.hero}><span className={s.kicker}>Tenant portal access</span><h1>{w.data.display_name}</h1><p>Manage verified tenant access to rental records, notices and maintenance.</p></div>
    <section className={s.panel}><h2>{enabled?'Tenant portal enabled':'Tenant portal disabled'}</h2>
     {problem?<p role="alert">Unable to load tenant access records. Please try again.</p>:<p>{linkedCount} linked tenant account{linkedCount===1?'':'s'} · {total} registered tenant{total===1?'':'s'}</p>}
     <p>{enabled?'Only tenants with a linked verified account can sign in to view their own records.':owner?'Enable the tenant portal in Settings before linking verified tenant accounts.':'Ask your workspace owner to enable the tenant portal.'}</p>
     <div className={s.actions}>{owner&&<Link className={s.primary} href={`/business/property?org=${org}&tab=settings`}>{enabled?'Grant tenant access':'Enable tenant portal'}</Link>}<Link href={`/business/property?org=${org}&tab=tenants`}>Tenant directory →</Link></div>
     {enabled&&owner&&<p className={s.fine}>Share this sign-in path with tenants after linking their account: <span>/business/tenant?org={org}</span></p>}
    </section>
    <section className={s.panel}><h2>Tenant access status</h2>{!problem&&(tenants.data?.length?tenants.data.map(t=><div className={s.row} key={t.id}><span><strong>{t.name}</strong><small>{t.status}</small></span><span>{t.user_id?(enabled?'Account linked':'Account linked · portal disabled'):'Account not linked'}</span></div>):<p>No tenants registered. Add your first tenant in the tenant directory.</p>)}
     {!problem&&total>50&&<p className={s.fine}>Showing the first 50 tenants. Open the tenant directory to view the full portfolio.</p>}
    </section></div>
   </main>;
  }
 }
 return <main className={s.page} data-workspace-shell><div className={s.shell}><div className={s.hero}><span className={s.kicker}>SCP Tenant Portal</span><h1>Tenant access is not active</h1><p>Ask your property manager to link your verified account to your tenancy. This protects the privacy of your rental records.</p></div><div className={s.actions}><Link className={s.primary} href="/">Return home</Link><Link href="/business/property">Property Management →</Link></div></div></main>;
}
