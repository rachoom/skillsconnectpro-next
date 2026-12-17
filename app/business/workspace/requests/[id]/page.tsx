import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { RequestActions } from './request-actions';
import { BookingPanel } from './booking-panel';
import { RecordForm } from '../../workspace';
import type { BusinessContractor, BusinessEvent, BusinessQuote, BusinessRequest, BusinessSite } from '../../types';
import styles from '../../workspace.module.css';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ org?: string }> };
const money = (n: number) => new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:0}).format(n);

export default async function BusinessRequestPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { org } = await searchParams;
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/business/workspace/requests/${id}`)}`);
  if (!org || !/^[0-9a-f-]{36}$/i.test(org)) notFound();
  const [membership, requestResult, siteResult, quotesResult, activityResult, contractorResult, bookingsResult] = await Promise.all([
    supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle(),
    supabase.from('business_requests').select('id,organisation_id,site_id,title,description,category,priority,coordination,status,assigned_contractor_id,estimated_cost,approved_cost,invoice_cost,recorded_payment,due_at,created_at,updated_at').eq('organisation_id',org).eq('id',id).maybeSingle(),
    supabase.from('business_sites').select('id,organisation_id,name,address,property_type,reference,manager_name').eq('organisation_id',org),
    supabase.from('business_quotes').select('id,request_id,contractor_name,amount,currency,status,created_at,decided_at').eq('organisation_id',org).eq('request_id',id).order('created_at',{ascending:false}),
    supabase.from('business_activity').select('id,request_id,event_type,detail,created_at').eq('organisation_id',org).eq('request_id',id).order('created_at',{ascending:false}),
    supabase.from('business_contractors').select('id,organisation_id,display_name,trade,contact_email,contact_phone,private_notes').eq('organisation_id',org),
    supabase.from('business_bookings').select('id,starts_at,ends_at,notes,status,delivery_status,contractor_id,proposed_starts_at,proposed_notes,created_at,token_expires_at').eq('organisation_id',org).eq('request_id',id).order('created_at',{ascending:false}),
  ]);
  if (!membership.data || !requestResult.data || requestResult.error) notFound();
  const role = membership.data.role as string;
  const request = requestResult.data as BusinessRequest;
  const site = (siteResult.data as BusinessSite[] || []).find(s=>s.id===request.site_id);
  const quotes = quotesResult.data as BusinessQuote[] || [];
  const events = activityResult.data as BusinessEvent[] || [];
  const contractors = contractorResult.data as BusinessContractor[] || [];
  const bookings = bookingsResult.data || [];
  return <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}><header className={styles.header}><div className={styles.headerInner}><Link className={styles.brand} href={`/business/workspace?org=${org}&tab=requests`}>← SCP Business</Link><div className={styles.headerLinks}><Link href="/business">For Business</Link></div></div></header><div className={styles.shell}><WorkspaceMenu title="Maintenance request" items={[{id:'brief',label:'Maintenance brief',href:'#request-brief'},{id:'bookings',label:'Contractor scheduling',href:'#request-bookings'},{id:'quotes',label:'Quotations & approvals',href:'#request-quotes'},{id:'costs',label:'Cost controls',href:'#request-costs'},{id:'history',label:'Activity history',href:'#request-history'},...(['owner','manager','coordinator'].includes(role)?[{id:'record-quote',label:'Record quotation',href:'#business-form-record_quote'},{id:'progress',label:'Update work progress',href:'#request-actions'}]:[])]} workspaces={[{id:'business',label:'Business workspace',href:`/business/workspace?org=${org}`},...(['owner','manager','finance','viewer'].includes(role)?[{id:'property',label:'Property Management',href:`/business/property?org=${org}`}]:[])]}/>
    <div className={styles.intro}><div><span className={styles.eyebrow}>{site?.name || 'Site'} · {request.priority}</span><h1>{request.title}</h1><p>{request.category} · {request.coordination.replaceAll('_',' ')} · {request.status.replaceAll('_',' ')}</p></div></div>
    <div className={styles.split}><div><section id="request-brief" className={styles.panel}><h2>Maintenance brief</h2><p>{request.description}</p><p className={styles.fine}>{site?.address || 'Address not recorded'}</p></section><BookingPanel organisationId={org} requestId={id} contractors={contractors} bookings={bookings} canManage={['owner','manager','coordinator'].includes(role)}/><section id="request-quotes" className={styles.panel}><h2>Quotations</h2>{quotes.length?quotes.map(quote=><article key={quote.id} className={styles.row}><span><strong>{quote.contractor_name} · {money(Number(quote.amount))}</strong><small>{quote.status.replaceAll('_',' ')} · {new Date(quote.created_at).toLocaleDateString('en-ZA')}</small></span><RequestActions organisationId={org} requestId={id} role={role} quote={quote} /></article>):<div className={styles.empty}>No quotation recorded yet.</div>}</section><section id="request-history" className={styles.panel}><h2>Activity history</h2><div className={styles.list}>{events.map(event=><div key={event.id} className={styles.row}><span><strong>{event.detail}</strong><small>{new Date(event.created_at).toLocaleString('en-ZA')}</small></span></div>)}</div></section></div>
      <aside><section id="request-costs" className={styles.panel}><h2>Cost controls</h2><p>Estimate: {request.estimated_cost===null?'Not recorded':money(Number(request.estimated_cost))}</p><p>Approved: {request.approved_cost===null?'Not approved':money(Number(request.approved_cost))}</p><p>Invoiced: {request.invoice_cost===null?'Not recorded':money(Number(request.invoice_cost))}</p><p>Paid: {request.recorded_payment===null?'Not recorded':money(Number(request.recorded_payment))}</p><p className={styles.fine}>These amounts represent different stages. An estimate is not an approved expense or a payment.</p></section>{['owner','manager','coordinator'].includes(role)&&contractors.length>0&&<RecordForm action="assign_contractor" organisationId={org} label="Assign contractor"><h2>Assign your contractor</h2><input type="hidden" name="requestId" value={id} /><label>Contractor<select name="contractorId" defaultValue={request.assigned_contractor_id||''} required><option value="">Select</option>{contractors.map(c=><option key={c.id} value={c.id}>{c.display_name} · {c.trade}</option>)}</select></label><p className={styles.fine}>This saves your contractor choice; it does not send a booking request. Use Contractor scheduling to agree the visit.</p></RecordForm>}<div id="request-actions"><RequestActions organisationId={org} requestId={id} role={role} /></div></aside></div>
  </div></main>;
}
