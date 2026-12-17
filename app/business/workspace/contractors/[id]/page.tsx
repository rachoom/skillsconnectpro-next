import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import {ContractorContact} from '../../contractor-contact';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { RecordForm } from '../../workspace';
import type { BusinessContractor, BusinessDocument, BusinessRequest } from '../../types';
import styles from '../../workspace.module.css';

export const dynamic = 'force-dynamic';
export default async function ContractorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ org?: string }> }) {
  const { id } = await params; const { org } = await searchParams;
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect('/sign-in?next=%2Fbusiness%2Fworkspace');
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
  return <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}><header className={styles.header}><div className={styles.headerInner}><Link className={styles.brand} href={`/business/workspace?org=${org}&tab=contractors`}>← SCP Business</Link></div></header><div className={styles.shell}><WorkspaceMenu title="Contractor record" items={[{id:'work',label:'Assigned work',href:'#contractor-work'},{id:'documents',label:'Documentation tracker',href:'#contractor-documents'},...(canEdit?[{id:'edit',label:'Edit contractor',href:'#business-form-update_contractor'}]:[])]} workspaces={[{id:'business',label:'Business workspace',href:`/business/workspace?org=${org}`},...(['owner','manager','finance','viewer'].includes(member.data.role)?[{id:'property',label:'Property Management',href:`/business/property?org=${org}`}]:[])]}/>
    <div className={styles.intro}><div><span className={styles.eyebrow}>Private contractor record</span><h1>{contractor.display_name}</h1><p>{contractor.trade || 'General'} · {contractor.contact_phone || contractor.contact_email || 'Contact not recorded'}</p></div></div>
    <div className={styles.split}><div><ContractorContact contractor={contractor}/><section id="contractor-work" className={styles.panel}><h2>Assigned work</h2><div className={styles.list}>{requests.length ? requests.map(r=><Link key={r.id} className={styles.row} href={`/business/workspace/requests/${r.id}?org=${org}`}><span><strong>{r.title}</strong><small>{r.status.replaceAll('_',' ')}</small></span><span className={styles.badge}>Open →</span></Link>) : <div className={styles.empty}>No maintenance requests assigned yet. Open a request to assign this contractor.</div>}</div></section><section id="contractor-documents" className={styles.panel}><h2>Documentation tracker</h2><div className={styles.list}>{documents.length ? documents.map(d=><div key={d.id} className={styles.row}><span><strong>{d.document_type.replaceAll('_',' ')}</strong><small>{d.expires_on ? `Expires ${d.expires_on}` : 'No expiry recorded'}</small></span><span className={styles.badge}>{d.status.replaceAll('_',' ')}</span></div>) : <div className={styles.empty}>No requirements tracked. Add one from the Contractors section.</div>}</div></section></div>
    {canEdit && <RecordForm action="update_contractor" organisationId={org} label="Save contractor details"><h2>Edit contractor</h2><input type="hidden" name="contractorId" value={id} /><label>Name<input name="name" defaultValue={contractor.display_name} minLength={2} maxLength={140} required /></label><label>Trade<input name="trade" defaultValue={contractor.trade} maxLength={80} /></label><label>Email<input name="email" type="email" defaultValue={contractor.contact_email} maxLength={254} /></label><label>Phone<input name="phone" type="tel" defaultValue={contractor.contact_phone} maxLength={40} /></label><label>Private notes<textarea name="notes" defaultValue={contractor.private_notes} maxLength={1000} /></label><p className={styles.fine}>Changes update your private contractor directory.</p></RecordForm>}
    </div></div></main>;
}
