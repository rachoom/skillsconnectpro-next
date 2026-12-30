import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {loadPropertyWorkspace} from '@/services/propertyWorkspace';
import {PropertyPortal} from './property-portal';
import {ActivateProperty} from './activate';
import {PropertyWorkspaceSetup} from './setup';
import s from './property.module.css';
import {normalisePropertyTab,propertyWorkspaceHref} from '@/services/propertyNavigation.mjs';
import {ModuleTiles} from '@/components/ModuleTiles';
import {PropertyAutoScroll} from './property-auto-scroll';
import {propertyAgentCloudVoiceEnabled} from '@/services/propertyThaboVoice.mjs';
export const dynamic='force-dynamic';
export const metadata={title:'SCP Property Management | Skills Connect Pro'};
const roles=['owner','manager','finance','viewer'];
export default async function PropertyPage({searchParams}:{searchParams:Promise<{org?:string;tab?:string;filter?:string;new?:string;record?:string}>}){
 const p=await searchParams;
 const tab=normalisePropertyTab(p.tab),filter=tab&&typeof p.filter==='string'?p.filter:'';
 const {supabase,user}=await getAuthenticatedAccount();
 if(!user)redirect('/sign-in?next='+encodeURIComponent(propertyWorkspaceHref({org:p.org,tab,filter,newWorkspace:p.new==='1'})));
 const m=await supabase.from('business_memberships').select('organisation_id,role').eq('user_id',user.id);
 if(m.error)return <main className={s.page}><div className={s.shell}><h1>Property workspace unavailable</h1><p>Try again shortly. Your records have not changed.</p><Link href="/business/workspace">Business workspace →</Link></div></main>;
 const memberships=(m.data??[]).filter(x=>roles.includes(x.role));
 if(p.new==='1')return <PropertyWorkspaceSetup existing={memberships.length>0} requestedTab={tab} requestedFilter={filter}/>;
 if(p.org&&!memberships.some(x=>x.organisation_id===p.org))return <main className={s.page}><div className={s.shell}><h1>Property workspace unavailable</h1><p>Select a business you have permission to access.</p><Link href={propertyWorkspaceHref({tab,filter})}>Choose a workspace →</Link></div></main>;
 if(!memberships.length)return <PropertyWorkspaceSetup existing={false} requestedTab={tab} requestedFilter={filter}/>;
 if(!p.org&&memberships.length>1){
  const names=await supabase.from('business_organisations').select('id,name').in('id',memberships.map(x=>x.organisation_id));
  return <main className={s.page} data-workspace-shell><div className={s.shell}><div className={s.hero}><span className={s.kicker}>SCP Property Management</span><h1>Choose your workspace</h1><p>Each business has its own private properties, tenants and financial records.</p></div><PropertyAutoScroll target="pm-workspaces"/><section id="pm-workspaces" tabIndex={-1} data-property-scroll-target className={s.panel}><ModuleTiles label="Your property workspaces" items={[...memberships.map(x=>({id:x.organisation_id,label:names.data?.find(n=>n.id===x.organisation_id)?.name??'Business workspace',description:x.role,visualIcon:'properties',href:propertyWorkspaceHref({org:x.organisation_id,tab,filter})})),{id:'new',label:'Create a new property workspace',visualIcon:'properties',href:propertyWorkspaceHref({newWorkspace:true,tab,filter})}]}/></section></div></main>;
 }
 const org=memberships.find(x=>x.organisation_id===p.org)??memberships[0];
 const result=await loadPropertyWorkspace(org.organisation_id);
 if(!result.data){
  if(result.status!==403)return <main className={s.page}><div className={s.shell}><h1>Property workspace unavailable</h1><p>{result.error||'Please try again shortly.'}</p><Link href="/business/workspace">Business workspace →</Link></div></main>;
  const name=await supabase.from('business_organisations').select('name').eq('id',org.organisation_id).maybeSingle();
  return <ActivateProperty requestedTab={tab} requestedFilter={filter} org={org.organisation_id} owner={org.role==='owner'} name={name.data?.name??'Your existing business'} error={result.error||'Workspace unavailable.'}/>;
 }
 const cloudVoiceEnabled=propertyAgentCloudVoiceEnabled({environment:process.env.VERCEL_ENV,cloudEnabled:process.env.SCP_ASSISTANT_CLOUD_VOICE_ENABLED,scope:process.env.THABO_TOOL_ENGINE_LIVE_SCOPE,userId:user.id,organisationId:org.organisation_id});
 return <PropertyPortal cloudVoiceEnabled={cloudVoiceEnabled} key={org.organisation_id} data={result.data} initialTab={tab||'overview'} initialFilter={filter} initialRecord={typeof p.record==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.record)?p.record:''} autoOpenMobile={!tab&&!filter}/>;
}
