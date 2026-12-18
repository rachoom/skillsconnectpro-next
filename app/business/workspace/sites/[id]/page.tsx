import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import {WorkspaceAutoScroll} from '@/components/WorkspaceAutoScroll';
import {BusinessWorkspaceHeader} from '../../business-header';
import {BusinessRecordTile} from '../../business-record-tile';
import { notFound, redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import styles from '../../workspace.module.css';
import type { BusinessRequest, BusinessSite } from '../../types';
import { RecordForm } from '../../workspace';

export const dynamic='force-dynamic';
export default async function BusinessSitePage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{org?:string}>}){
  const {id}=await params;const {org}=await searchParams;
  const {supabase,user}=await getAuthenticatedAccount();
  if(!user)redirect('/sign-in?next='+encodeURIComponent(`/business/workspace/sites/${id}?org=${org||''}`));
  if(!org||!/^[0-9a-f-]{36}$/i.test(org))notFound();
  const [siteResult,requestResult,memberResult]=await Promise.all([
    supabase.from('business_sites').select('id,organisation_id,name,address,property_type,reference,manager_name').eq('organisation_id',org).eq('id',id).maybeSingle(),
    supabase.from('business_requests').select('id,organisation_id,site_id,title,description,category,priority,coordination,status,estimated_cost,approved_cost,invoice_cost,recorded_payment,due_at,created_at,updated_at').eq('organisation_id',org).eq('site_id',id).order('created_at',{ascending:false}),
    supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle(),
  ]);
  if(!siteResult.data||!memberResult.data)notFound();
  const site=siteResult.data as BusinessSite;const requests=(requestResult.data||[]) as BusinessRequest[];
  const paid=requests.reduce((total,r)=>total+Number(r.recorded_payment||0),0);
  const money=new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:0}).format(paid);
  const role=memberResult.data.role,propertyAccess=['owner','manager','finance','viewer'].includes(role);
  return <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}><BusinessWorkspaceHeader org={org} propertyAccess={propertyAccess} backHref={`/business/workspace?org=${org}&tab=sites&focus=records`}/><div className={styles.shell}>
   <div id="site-overview" tabIndex={-1} data-business-scroll-target className={styles.intro+' '+styles.identity}><div><span className={styles.eyebrow}>Property & site record</span><h1>{site.name}</h1><p>{site.address||'Address not recorded'} · {site.property_type}{site.reference?` · ${site.reference}`:''}</p></div></div>
   <WorkspaceMenu title="Property record" currentLabel="Property functions" showLauncher launcherId="site-launcher" triggerId="business-functions-menu" items={[{id:'details',label:'Property overview',visualIcon:'properties',href:'#site-overview'},{id:'history',label:'Maintenance history',visualIcon:'maintenance',href:'#site-history'},...(['owner','manager'].includes(role)?[{id:'edit',label:'Edit site details',visualIcon:'settings',href:'#business-form-update_site'}]:[]),...(['owner','manager','coordinator'].includes(role)?[{id:'request',label:'New maintenance request',visualIcon:'maintenance',href:`/business/workspace?org=${org}&tab=requests&site=${id}`}]:[])]} workspaces={[{id:'business',label:'Business workspace',href:`/business/workspace?org=${org}`},...(propertyAccess?[{id:'property',label:'Property Management',href:`/business/property?org=${org}`}]:[])]}/>
   <WorkspaceAutoScroll target="site-launcher" preferHash/>
   <div className={styles.recordGrid}><BusinessRecordTile icon="maintenance" label="Requests" description={String(requests.length)} href="#site-history"/><BusinessRecordTile icon="maintenance" label="Open work" description={String(requests.filter(r=>!['closed','completed','cancelled'].includes(r.status)).length)}/><BusinessRecordTile icon="reports" label="Recorded payments" description={money}/><BusinessRecordTile icon="team" label="Manager" description={site.manager_name||'Not assigned'}/></div><section id="site-history" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Maintenance history</h2><div className={styles.recordGrid}>{requests.length?requests.map(r=><BusinessRecordTile icon="maintenance" label={r.title} description={r.category+' · '+new Date(r.created_at).toLocaleDateString('en-ZA')} status={r.status.replaceAll('_',' ')} href={`/business/workspace/requests/${r.id}?org=${org}`} key={r.id}/>):<div className={styles.empty}>No maintenance recorded for this site yet.</div>}</div></section>{['owner','manager'].includes(memberResult.data?.role||'')&&<RecordForm action="update_site" organisationId={org} label="Save site details"><h2>Edit site details</h2><input type="hidden" name="siteId" value={id} /><label>Name<input name="name" defaultValue={site.name} minLength={2} maxLength={140} required /></label><label>Address<input name="address" defaultValue={site.address} maxLength={300} /></label><div className={styles.formColumns}><label>Property type<select name="propertyType" defaultValue={site.property_type}>{['Residential','Commercial','School','Retail','Other'].map(type=><option key={type}>{type}</option>)}</select></label><label>Unit or reference<input name="reference" defaultValue={site.reference} maxLength={80} /></label></div><label>Property manager<input name="managerName" defaultValue={site.manager_name} maxLength={100} /></label></RecordForm>}</div></main>;
}
