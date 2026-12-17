import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {loadPropertyWorkspace} from '@/services/propertyWorkspace';
import {PropertyPortal} from './property-portal';
import {ActivateProperty} from './activate';
import {PropertyWorkspaceSetup} from './setup';
import s from './property.module.css';
export const dynamic='force-dynamic';
export const metadata={title:'SCP Property Management | Skills Connect Pro'};
const roles=['owner','manager','finance','viewer'];
export default async function PropertyPage({searchParams}:{searchParams:Promise<{org?:string;tab?:string;filter?:string;new?:string}>}){
 const p=await searchParams;
 const {supabase,user}=await getAuthenticatedAccount();
 if(!user){const query=new URLSearchParams();if(p.org)query.set('org',p.org);if(p.new==='1')query.set('new','1');if(p.tab)query.set('tab',p.tab);redirect('/sign-in?next='+encodeURIComponent('/business/property'+(query.toString()?'?'+query.toString():'')));}
 const m=await supabase.from('business_memberships').select('organisation_id,role').eq('user_id',user.id);
 if(m.error)return <main className={s.page}><div className={s.shell}><h1>Property workspace unavailable</h1><p>Try again shortly. Your records have not changed.</p><Link href="/business/workspace">Business workspace →</Link></div></main>;
 const memberships=(m.data??[]).filter(x=>roles.includes(x.role));
 if(p.new==='1')return <PropertyWorkspaceSetup existing={memberships.length>0}/>;
 if(p.org&&!memberships.some(x=>x.organisation_id===p.org))return <main className={s.page}><div className={s.shell}><h1>Property workspace unavailable</h1><p>Select a business you have permission to access.</p><Link href="/business/property">Choose a workspace →</Link></div></main>;
 if(!memberships.length)return <PropertyWorkspaceSetup existing={false}/>;
 if(!p.org&&memberships.length>1){
  const names=await supabase.from('business_organisations').select('id,name').in('id',memberships.map(x=>x.organisation_id));
  return <main className={s.page} data-workspace-shell><div className={s.shell}><div className={s.hero}><span className={s.kicker}>SCP Property Management</span><h1>Choose your workspace</h1><p>Each business has its own private properties, tenants and financial records.</p></div><section className={s.panel}>{memberships.map(x=><Link key={x.organisation_id} className={s.row} href={'/business/property?org='+encodeURIComponent(x.organisation_id)}><strong>{names.data?.find(n=>n.id===x.organisation_id)?.name??'Business workspace'}</strong><span>{x.role} →</span></Link>)}<Link className={s.primary} href="/business/property?new=1">Create a new property workspace</Link></section></div></main>;
 }
 const org=memberships.find(x=>x.organisation_id===p.org)??memberships[0];
 const result=await loadPropertyWorkspace(org.organisation_id);
 if(!result.data){
  if(result.status!==403)return <main className={s.page}><div className={s.shell}><h1>Property workspace unavailable</h1><p>{result.error||'Please try again shortly.'}</p><Link href="/business/workspace">Business workspace →</Link></div></main>;
  const name=await supabase.from('business_organisations').select('name').eq('id',org.organisation_id).maybeSingle();
  return <ActivateProperty org={org.organisation_id} owner={org.role==='owner'} name={name.data?.name??'Your existing business'} error={result.error||'Workspace unavailable.'}/>;
 }
 return <PropertyPortal key={org.organisation_id} data={result.data} initialTab={p.tab||'overview'} initialFilter={p.filter||''} autoOpenMobile={!p.tab&&!p.filter}/>;
}
