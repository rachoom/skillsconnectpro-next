import {businessProviderDirectoryHref} from '@/services/businessProviderBooking.mjs';
import {businessActivityDestination} from '@/services/businessActivityNavigation.mjs';
import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import {MaintenanceContractorPicker} from '@/components/MaintenanceContractorPicker';
import {WorkspaceAutoScroll} from '@/components/WorkspaceAutoScroll';
import {BusinessWorkspaceHeader} from '../../business-header';
import {BusinessRecordTile} from '../../business-record-tile';
import { notFound, redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { RequestActions } from './request-actions';
import { BookingPanel } from './booking-panel';
import { RecordForm } from '../../workspace';
import type { BusinessContractor, BusinessEvent, BusinessQuote, BusinessRequest, BusinessSite } from '../../types';
import {Exchange,type ExchangeItem} from '@/components/maintenance/Exchange';
import styles from '../../workspace.module.css';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ org?: string }> };
const money = (n: number) => new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',minimumFractionDigits:2,maximumFractionDigits:2}).format(n);

export default async function BusinessRequestPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { org } = await searchParams;
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/business/workspace/requests/${id}?org=${org||''}`)}`);
  if (!org || !/^[0-9a-f-]{36}$/i.test(org)) notFound();
  const [membership, requestResult, siteResult, quotesResult, activityResult, contractorResult, bookingsResult, exchange] = await Promise.all([
    supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle(),
    supabase.from('business_requests').select('id,organisation_id,site_id,title,description,category,priority,coordination,status,assigned_contractor_id,preferred_marketplace_provider_id,preferred_marketplace_provider_name,estimated_cost,approved_cost,invoice_cost,recorded_payment,due_at,created_at,updated_at').eq('organisation_id',org).eq('id',id).maybeSingle(),
    supabase.from('business_sites').select('id,organisation_id,name,address,property_type,reference,manager_name').eq('organisation_id',org),
    supabase.from('business_quotes').select('id,request_id,contractor_name,amount,currency,status,created_at,decided_at').eq('organisation_id',org).eq('request_id',id).order('created_at',{ascending:false}),
    supabase.from('business_activity').select('id,request_id,event_type,detail,created_at').eq('organisation_id',org).eq('request_id',id).order('created_at',{ascending:false}),
    supabase.from('business_contractors').select('id,organisation_id,display_name,trade,contact_email,contact_phone,private_notes').eq('organisation_id',org),
    supabase.from('business_bookings').select('id,starts_at,ends_at,notes,status,delivery_status,contractor_id,marketplace_provider_id,marketplace_provider_name,proposed_starts_at,proposed_notes,created_at,token_expires_at').eq('organisation_id',org).eq('request_id',id).order('created_at',{ascending:false}),
    supabase.rpc('maintenance_exchange_list',{p_request:id,p_provider:null}),
  ]);
  if (!membership.data || !requestResult.data || requestResult.error) notFound();
  const role = membership.data.role as string;
  const request = requestResult.data as BusinessRequest;
  const inactive=['completed','closed','cancelled'].includes(request.status);
  const site = (siteResult.data as BusinessSite[] || []).find(s=>s.id===request.site_id);
  const quotes = quotesResult.data as BusinessQuote[] || [];
  const events = activityResult.data as BusinessEvent[] || [];
  const contractors = contractorResult.data as BusinessContractor[] || [];
  const linked:ExchangeItem[]=Array.isArray(exchange.data)?exchange.data:[];
  const pendingReview=linked.some(x=>x.status==='approved'||x.status==='invoice submitted');
  const completed=request.status==='completed' && !pendingReview;
  const bookings = bookingsResult.data || [];
  const canManage=['owner','manager','coordinator'].includes(role),propertyAccess=['owner','manager','finance','viewer'].includes(role);
  const canSelect=canManage && request.approved_cost==null && ['request_received','assessment_required','contractor_sourcing','awaiting_quotations','awaiting_approval','on_hold'].includes(request.status) && !quotes.some(q=>['submitted','approved'].includes(q.status));
  const target=canManage && request.preferred_marketplace_provider_id && request.approved_cost==null &&
    ['request_received','assessment_required','contractor_sourcing','awaiting_quotations','awaiting_approval'].includes(request.status)
    ? {id,provider:request.preferred_marketplace_provider_id,name:request.preferred_marketplace_provider_name||'Selected provider'}:undefined;
  return <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}><BusinessWorkspaceHeader org={org} propertyAccess={propertyAccess} backHref={`/business/workspace?org=${org}&tab=requests&focus=records`}/><div className={styles.shell}>
    <div className={styles.intro+' '+styles.identity}><div><span className={styles.eyebrow}>{site?.name || 'Site'} · {request.priority}</span><h1>{request.title}</h1><p>{request.category} · {request.coordination.replaceAll('_',' ')} · {request.status.replaceAll('_',' ')}</p></div></div>
    <WorkspaceMenu title="Maintenance request" currentLabel="Request functions" showLauncher launcherId="request-launcher" triggerId="business-functions-menu" items={[{id:'brief',label:'Maintenance brief',visualIcon:'maintenance',href:'#request-brief'},...(canManage&&!inactive?[{id:'bookings',label:'Plan a contractor visit',visualIcon:'scheduling',href:'#request-booking-form'},{id:'scp-provider',label:'Invite an SCP provider',visualIcon:'contractors',href:businessProviderDirectoryHref(org,id)}]:[]),{id:'view-bookings',label:'View contractor bookings',visualIcon:'scheduling',href:'#request-bookings'},{id:'quotes',label:'Quotations & approvals',visualIcon:'quotations',href:'#request-quotes'},{id:'costs',label:'Cost controls',visualIcon:'expenses',href:'#request-costs'},{id:'history',label:'Activity history',visualIcon:'reports',href:'#request-history'},...(canManage&&!inactive?[{id:'record-quote',label:'Record quotation',visualIcon:'quotations',href:'#business-form-record_quote'},{id:'progress',label:'Update work progress',visualIcon:'maintenance',href:'#request-progress'},...(canSelect?[{id:'assign',label:'Choose contractor',visualIcon:'contractors',href:'#business-form-select_contractor'}]:[])]:[]),...(['owner','finance'].includes(role)?[{id:'record-money',label:'Record invoice or payment',visualIcon:'rent',href:'#request-money-form'}]:[])]} workspaces={[{id:'business',label:'Business workspace',href:`/business/workspace?org=${org}`},...(propertyAccess?[{id:'property',label:'Property Management',href:`/business/property?org=${org}`}]:[])]}/>
    <WorkspaceAutoScroll target="request-launcher" preferHash/>
    <div className={styles.split}><div><section id="request-brief" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Maintenance brief</h2><p>{request.description}</p><p className={styles.fine}>{site?.address || 'Address not recorded'}</p></section><BookingPanel linkedApproval={linked.some(x=>x.status==='approved')} key={String(request.assigned_contractor_id||request.preferred_marketplace_provider_id||'unassigned')} organisationId={org} requestId={id} contractors={contractors} bookings={bookings} assignedContractorId={request.assigned_contractor_id} preferredProviderId={request.preferred_marketplace_provider_id} preferredProviderName={request.preferred_marketplace_provider_name} canManage={canManage&&!inactive&&!linked.some(x=>x.jobStatus==='completed'&&['approved','invoice submitted','reviewed'].includes(x.status))}/><section id="request-quotes" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Quotations</h2><Exchange target={target} items={linked} review={['owner','finance'].includes(role)} unavailable={!!exchange.error}/><div className={styles.recordGrid}>{quotes.length?quotes.map(quote=><BusinessRecordTile key={quote.id} icon="quotations" label={quote.contractor_name+' · '+money(Number(quote.amount))} description={[linked.find(x=>x.offerId===quote.id)?.quoteNumber,new Date(quote.created_at).toLocaleDateString('en-ZA')].filter(Boolean).join(' · ')} status={quote.status.replaceAll('_',' ')} href={`/business/workspace?org=${encodeURIComponent(org)}&tab=quotes&focus=records`} actionLabel="Open Quotations workspace">{quote.status==='submitted'&&['owner','manager','finance'].includes(role)&&<RequestActions closed={inactive} organisationId={org} requestId={id} role={role} quote={quote}/>}</BusinessRecordTile>):<div className={styles.empty}>No quotation recorded yet.</div>}</div></section><section id="request-history" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Activity history</h2><p className={styles.fine}>Tap an activity to open its related record or function. Historical entries stay unchanged.</p><div className={styles.recordGrid}>{events.map(event=>{const target=businessActivityDestination(event,{organisationId:org,requestId:id,contractors,canManage});return <BusinessRecordTile key={event.id} icon="reports" label={event.detail} description={new Date(event.created_at).toLocaleString('en-ZA')} href={target.href} actionLabel={target.actionLabel}/>;})}</div></section></div>
      <aside><section id="request-costs" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Cost controls</h2><p>Estimate: {request.estimated_cost===null?'Not recorded':money(Number(request.estimated_cost))}</p><p>Approved: {request.approved_cost===null?'Not approved':money(Number(request.approved_cost))}</p><p>Invoiced: {request.invoice_cost===null?'Not recorded':money(Number(request.invoice_cost))}</p><p>Paid: {request.recorded_payment===null?'Not recorded':money(Number(request.recorded_payment))}</p> {Number(request.recorded_payment)>Number(request.invoice_cost??0)&&<p role="alert">Reconcile excess payment of {money(Number(request.recorded_payment)-Number(request.invoice_cost??0))}. Check totals before closing.</p>}<p className={styles.fine}>These amounts represent different stages. An estimate is not an approved expense or a payment.</p></section>{canSelect&&<RecordForm action="select_contractor" organisationId={org} label="Save contractor choice"><h2>Choose contractor</h2><input type="hidden" name="requestId" value={id}/><MaintenanceContractorPicker organisationId={org} selectionRequired/><p className={styles.fine}>Choose your own contractor or an approved SCP provider. For a linked SCP provider, request a quotation in the Quotations section after saving.</p></RecordForm>}<div id="request-actions"><RequestActions waitingForProvider={linked.some(x=>x.status==='approved'&&x.jobStatus!=='completed')} closed={inactive} completed={completed} organisationId={org} requestId={id} role={role} /></div></aside></div>
  </div></main>;
}
