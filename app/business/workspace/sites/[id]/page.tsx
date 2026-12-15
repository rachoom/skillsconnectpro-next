import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import styles from '../../workspace.module.css';
import type { BusinessRequest, BusinessSite } from '../../types';
import { RecordForm } from '../../workspace';

export const dynamic='force-dynamic';
export default async function BusinessSitePage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{org?:string}>}){
  const {id}=await params;const {org}=await searchParams;
  const {supabase,user}=await getAuthenticatedAccount();
  if(!user)redirect('/sign-in?next=%2Fbusiness%2Fworkspace');
  if(!org||!/^[0-9a-f-]{36}$/i.test(org))notFound();
  const [siteResult,requestResult,memberResult]=await Promise.all([
    supabase.from('business_sites').select('id,organisation_id,name,address,property_type,reference,manager_name').eq('organisation_id',org).eq('id',id).maybeSingle(),
    supabase.from('business_requests').select('id,organisation_id,site_id,title,description,category,priority,coordination,status,estimated_cost,approved_cost,invoice_cost,recorded_payment,due_at,created_at,updated_at').eq('organisation_id',org).eq('site_id',id).order('created_at',{ascending:false}),
    supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle(),
  ]);
  if(!siteResult.data)notFound();
  const site=siteResult.data as BusinessSite;const requests=(requestResult.data||[]) as BusinessRequest[];
  const paid=requests.reduce((total,r)=>total+Number(r.recorded_payment||0),0);
  const money=new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:0}).format(paid);
  return <main className={styles.page}><header className={styles.header}><div className={styles.headerInner}><Link href={`/business/workspace?org=${org}&tab=sites`} className={styles.brand}>← SCP Business</Link></div></header><div className={styles.shell}><div className={styles.intro}><div><span className={styles.eyebrow}>Property & site record</span><h1>{site.name}</h1><p>{site.address||'Address not recorded'} · {site.property_type}{site.reference?` · ${site.reference}`:''}</p></div></div><div className={styles.grid}><div className={styles.metric}><span>Requests</span><strong>{requests.length}</strong></div><div className={styles.metric}><span>Open work</span><strong>{requests.filter(r=>!['closed','completed','cancelled'].includes(r.status)).length}</strong></div><div className={styles.metric}><span>Recorded payments</span><strong>{money}</strong></div><div className={styles.metric}><span>Manager</span><strong style={{fontSize:'1.1rem'}}>{site.manager_name||'Not assigned'}</strong></div></div><section className={styles.panel}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:14,flexWrap:'wrap'}}><h2>Maintenance history</h2>{['owner','manager','coordinator'].includes(memberResult.data?.role||'')&&<Link className={styles.button} href={`/business/workspace?org=${org}&tab=requests&site=${id}`}>New request for this site</Link>}</div><div className={styles.list}>{requests.length?requests.map(r=><Link className={styles.row} href={`/business/workspace/requests/${r.id}?org=${org}`} key={r.id}><span><strong>{r.title}</strong><small>{r.category} · {new Date(r.created_at).toLocaleDateString('en-ZA')}</small></span><span className={styles.badge}>{r.status.replaceAll('_',' ')}</span></Link>):<div className={styles.empty}>No maintenance recorded for this site yet.</div>}</div></section>{['owner','manager'].includes(memberResult.data?.role||'')&&<RecordForm action="update_site" organisationId={org} label="Save site details"><h2>Edit site details</h2><input type="hidden" name="siteId" value={id} /><label>Name<input name="name" defaultValue={site.name} minLength={2} maxLength={140} required /></label><label>Address<input name="address" defaultValue={site.address} maxLength={300} /></label><div className={styles.formColumns}><label>Property type<select name="propertyType" defaultValue={site.property_type}>{['Residential','Commercial','School','Retail','Other'].map(type=><option key={type}>{type}</option>)}</select></label><label>Unit or reference<input name="reference" defaultValue={site.reference} maxLength={80} /></label></div><label>Property manager<input name="managerName" defaultValue={site.manager_name} maxLength={100} /></label></RecordForm>}</div></main>;
}
