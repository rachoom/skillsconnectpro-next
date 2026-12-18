import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import {WorkspaceAutoScroll} from '@/components/WorkspaceAutoScroll';
import {BusinessWorkspaceHeader} from '../../business-header';
import {BusinessRecordTile} from '../../business-record-tile';
import { notFound, redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { RecordForm } from '../../workspace';
import type { BusinessContractor, BusinessDocument, BusinessRequest } from '../../types';
import styles from '../../workspace.module.css';

export const dynamic = 'force-dynamic';
export default async function ContractorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ org?: string }> }) {
  const { id } = await params; const { org } = await searchParams;
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect('/sign-in?next='+encodeURIComponent(`/business/workspace/contractors/${id}?org=${org||''}`));
  if (!org || !/^[0-9a-f-]{36}$/i.test(org) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [member, contractorResult, documentResult, requestResult] = await Promise.all([
    supabase.from('business_memberships').select('role').eq('organisation_id', org).eq('user_id', user.id).maybeSingle(),
    supabase.from('business_contractors').select('id,organisation_id,display_name,trade,contact_email,contact_phone,private_notes').eq('organisation_id', org).eq('id', id).maybeSingle(),
    supabase.from('business_contractor_documents').select('id,contractor_id,document_type,status,expires_on').eq('organisation_id', org).eq('contractor_id', id),
    supabase.from('business_requests').select('id,title,status,site_id').eq('organisation_id', org).eq('assigned_contractor_id', id).order('created_at', { ascending: false }),
  ]);
  if (!member.data || !contractorResult.data) notFound();
  const contractor = contractorResult.data as BusinessContractor;
  const documents = (documentResult.data || []) as BusinessDocument[];
  const requests = (requestResult.data || []) as BusinessRequest[];
  const canEdit = ['owner','manager','coordinator'].includes(member.data.role);
  const propertyAccess=['owner','manager','finance','viewer'].includes(member.data.role);
  return <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}><BusinessWorkspaceHeader org={org} propertyAccess={propertyAccess} backHref={`/business/workspace?org=${org}&tab=contractors&focus=records`}/><div className={styles.shell}>
    <div className={styles.intro+' '+styles.identity}><div><span className={styles.eyebrow}>Private contractor record</span><h1>{contractor.display_name}</h1><p>{contractor.trade || 'General'} · {contractor.contact_phone || contractor.contact_email || 'Contact not recorded'}</p></div></div>
    <WorkspaceMenu title="Contractor record" currentLabel="Contractor functions" showLauncher launcherId="contractor-launcher" triggerId="business-functions-menu" items={[{id:'work',label:'Assigned work',visualIcon:'maintenance',href:'#contractor-work'},{id:'documents',label:'Documentation tracker',visualIcon:'documents',href:'#contractor-documents'},...(canEdit?[{id:'edit',label:'Edit contractor',visualIcon:'settings',href:'#business-form-update_contractor'},{id:'track',label:'Track a document',visualIcon:'documents',href:'#business-form-track_document'}]:[])]} workspaces={[{id:'business',label:'Business workspace',href:`/business/workspace?org=${org}`},...(propertyAccess?[{id:'property',label:'Property Management',href:`/business/property?org=${org}`}]:[])]}/>
    <WorkspaceAutoScroll target="contractor-launcher" preferHash/>
    <div className={styles.split}><div><section id="contractor-work" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Assigned work</h2><div className={styles.recordGrid}>{requests.length ? requests.map(r=><BusinessRecordTile key={r.id} icon="maintenance" label={r.title} status={r.status.replaceAll('_',' ')} href={`/business/workspace/requests/${r.id}?org=${org}`}/>) : <div className={styles.empty}>No maintenance request assigned. Assignment saves your contractor choice without sending an invitation.</div>}</div></section><section id="contractor-documents" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Documentation tracker</h2><p>These entries record document requirements, not verification or compliance.</p><div className={styles.recordGrid}>{documents.length ? documents.map(d=><BusinessRecordTile key={d.id} icon="documents" label={d.document_type.replaceAll('_',' ')} description={d.expires_on ? `Expires ${d.expires_on}` : 'No expiry recorded'} status={d.status.replaceAll('_',' ')}/>) : <div className={styles.empty}>No requirements tracked.</div>}</div></section></div>
    <div>    {canEdit && <RecordForm action="update_contractor" organisationId={org} label="Save contractor details"><h2>Edit contractor</h2><input type="hidden" name="contractorId" value={id} /><label>Name<input name="name" defaultValue={contractor.display_name} minLength={2} maxLength={140} required /></label><label>Trade<input name="trade" defaultValue={contractor.trade} maxLength={80} /></label><label>Email<input name="email" type="email" defaultValue={contractor.contact_email} maxLength={254} /></label><label>Phone<input name="phone" type="tel" defaultValue={contractor.contact_phone} maxLength={40} /></label><label>Private notes<textarea name="notes" defaultValue={contractor.private_notes} maxLength={1000} /></label><p className={styles.fine}>This is a private contact record. No invitation or marketplace listing is sent.</p></RecordForm>}
    {canEdit&&<RecordForm action="track_document" organisationId={org} label="Track document requirement"><h2>Track a document</h2><input type="hidden" name="contractorId" value={id}/><label>Document type<select name="documentType"><option value="qualification">Trade qualification</option><option value="registration">Registration</option><option value="insurance">Insurance</option><option value="health_safety">Health &amp; safety</option><option value="work_authorisation">Work authorisation</option><option value="reference">Reference</option><option value="other">Other</option></select></label><label>Expiry date, if known<input name="expiresOn" type="date"/></label><p className={styles.fine}>Status begins as “Not submitted”. Sensitive files are not collected here.</p></RecordForm>}
    </div></div></div></main>;
}
