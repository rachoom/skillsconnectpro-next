'use client';
import {PlanRecoveryLinks} from '@/components/PlanRecoveryLinks';
import {ThaboAvatar} from '@/components/ThaboAvatar';
import {assistantPersonalName} from '@/services/assistantIdentity.mjs';
import {MaintenanceContractorPicker} from '@/components/MaintenanceContractorPicker';
import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import {ModuleTiles,type ModuleTileItem} from '@/components/ModuleTiles';
import {useWorkspaceAutoScroll,type WorkspaceScrollRequest} from '@/components/WorkspaceAutoScroll';
import {businessFilter,businessScrollTarget,businessWorkspaceHref} from '@/services/businessNavigation.mjs';
import {BusinessWorkspaceHeader} from './business-header';
import {BusinessRecordTile} from './business-record-tile';
import {WorkspaceWelcome} from '@/components/WorkspaceWelcome';
import {businessSectionVisuals} from '@/services/businessVisuals';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import {businessFinancialSummary,businessRequestFinance} from '@/services/businessFinance.mjs';
import {formatBusinessBookingDate,isDateOnlyBooking} from '@/services/businessBookingDate.mjs';
import {businessProviderDirectoryHref} from '@/services/businessProviderBooking.mjs';
import {pushWorkspaceLocation} from '@/services/appNavigation.mjs';
import { useRouter } from 'next/navigation';
import type { BusinessBooking, BusinessContractor, BusinessDocument, BusinessMember, BusinessOrg, BusinessQuote, BusinessRequest, BusinessSite } from './types';
import styles from './workspace.module.css';

type Props = { userId: string; memberships: BusinessMember[]; organisations: BusinessOrg[]; sites: BusinessSite[]; contractors: BusinessContractor[]; documents: BusinessDocument[]; requests: BusinessRequest[]; quotes: BusinessQuote[]; bookings: BusinessBooking[]; initialTab: string; initialOrgId?: string; initialSiteId?: string; initialFocus?:string;initialFilter?:string };
type Tab = 'overview' | 'assistant' | 'sites' | 'requests' | 'schedule' | 'contractors' | 'quotes' | 'reports' | 'settings';
const tabs: { key: Tab; label: string }[] = [
  { key:'overview', label:'Overview' }, { key:'assistant', label:'Thabo · Operations Assistant' }, { key:'sites', label:'Properties & Sites' },
  { key:'requests', label:'Maintenance Requests' }, { key:'schedule', label:'Scheduling & Diary' }, { key:'contractors', label:'Contractors' }, { key:'quotes', label:'Quotations & Approvals' },
  { key:'reports', label:'Reports' }, { key:'settings', label:'Business Settings' },
];
const money = (n: number) => new Intl.NumberFormat('en-ZA', { style:'currency', currency:'ZAR', maximumFractionDigits:0 }).format(n);
const date = (n: string) => new Date(n).toLocaleDateString('en-ZA', { dateStyle:'medium' });
const title = (s: string) => s.replaceAll('_',' ');

export function RecordForm({ action, organisationId, children, label, onSaved }: { action: string; organisationId?: string; children: ReactNode; label: string; onSaved?: (data: unknown) => void }) {
  const router = useRouter();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [success,setSuccess] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('');
    const form = event.currentTarget;
    try {
      const response = await fetch('/api/business/records', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ ...Object.fromEntries(new FormData(form)), action, organisationId }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Could not save this record.');
      setSuccess('Saved. Your workspace is updating.'); if (!action.startsWith('update_')) form.reset(); onSaved?.(payload.data); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Please try again.'); }
    finally { setBusy(false); }
  }
  return <form id={`business-form-${action}`} tabIndex={-1} data-business-scroll-target className={styles.form} onSubmit={submit}>{children}{error && <p role="alert" className={styles.alert}>{error}</p>}{success && <p role="status" className={styles.success}>{success}</p>}<button disabled={busy}>{busy?'Saving…':label}</button></form>;
}

export function BusinessWorkspace({ userId, memberships, organisations, sites, contractors, documents, requests, quotes, bookings, initialTab, initialOrgId, initialSiteId,initialFocus='',initialFilter='' }: Props) {
  const router = useRouter();
  const [tab,setTab] = useState<Tab>(tabs.some(t=>t.key===initialTab) ? initialTab as Tab : 'overview');
  const [filter,setFilter]=useState(()=>businessFilter(initialTab,initialFilter));
  const [assistantInput,setAssistantInput] = useState('');
  const [assistantAnswer,setAssistantAnswer] = useState('');
  const [assistantRecovery,setAssistantRecovery] = useState<unknown>(null);
  const [assistantHistory,setAssistantHistory] = useState<{role:'user'|'model';text:string}[]>([]);
  const [assistantBusy,setAssistantBusy] = useState(false);
  const currentMembership = memberships.find(m => m.organisation_id===initialOrgId) ?? memberships[0];
  const org = organisations.find(o=>o.id===currentMembership?.organisation_id);
  const orgId = org?.id;
  const assistantOrgRef = useRef(orgId);
  const [assistantOrg,setAssistantOrg] = useState(orgId);
  if (assistantOrg !== orgId) {
    assistantOrgRef.current = orgId;
    setAssistantOrg(orgId); setAssistantHistory([]); setAssistantInput(''); setAssistantAnswer(''); setAssistantRecovery(null); setAssistantBusy(false);
  }
  const role = currentMembership?.role || '';
  const edit = ['owner','manager','coordinator'].includes(role);
  const approve = ['owner','manager','finance'].includes(role);
  const active = requests.filter(r=>!['completed','closed','cancelled'].includes(r.status));
  const urgent = active.filter(r=>['urgent','emergency'].includes(r.priority));
  const pending = quotes.filter(q=>q.status==='submitted');
  const overdue = active.filter(r=>r.due_at && new Date(r.due_at).getTime()<Date.now());
  const finance=businessFinancialSummary(requests);
  const recorded=finance.recordedCents/100;
  const financialMoney=(cents:number)=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100);
  const documentsNeedingAttention=documents.filter(d=>d.status==='not_submitted'||d.status==='expired'||(d.expires_on && new Date(d.expires_on)<new Date())).length;
  const quoteRequests=requests.filter(r=>!['closed','cancelled'].includes(r.status));
  const attentionDocs=documents.filter(d=>d.status==='not_submitted'||d.status==='expired'||(d.expires_on&&new Date(d.expires_on)<new Date()));
  const targetFor=(next:Tab,focus='',f='')=>businessScrollTarget({tab:next,hasOrg:!!org,edit,owner:role==='owner',hasRequests:quoteRequests.length>0,focus,filter:f});
  const [scrollRequest,setScrollRequest]=useState<WorkspaceScrollRequest>(()=>({target:targetFor(tab,initialFocus,filter),preferHash:true}));
  useWorkspaceAutoScroll(scrollRequest);
  const jump=(target:string)=>setScrollRequest({target});
  const switchTab=(next:Tab,focus='',requestedFilter='')=>{const f=businessFilter(next,requestedFilter);setTab(next);setFilter(f);pushWorkspaceLocation(businessWorkspaceHref({org:orgId,tab:next,site:next==='requests'?initialSiteId:undefined,focus,filter:f}));jump(targetFor(next,focus,f));};
  useEffect(()=>{
    function restore(){const url=new URL(window.location.href);if(url.pathname!=='/business/workspace'||(url.searchParams.get('org')&&url.searchParams.get('org')!==orgId))return;const next=tabs.find(t=>t.key===url.searchParams.get('tab'))?.key??'overview';const f=businessFilter(next,url.searchParams.get('filter'));setTab(next);setFilter(f);setScrollRequest({target:businessScrollTarget({tab:next,hasOrg:!!org,edit,owner:role==='owner',hasRequests:quoteRequests.length>0,focus:url.searchParams.get('focus')||'',filter:f}),preferHash:true});}
    window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);
  },[orgId,org,edit,role,quoteRequests.length]);
  const viewedRequests=filter==='active'?active:filter==='urgent'?urgent:filter==='in-progress'?active.filter(r=>r.status==='in_progress'):filter==='overdue'?overdue:filter==='completed'?requests.filter(r=>['completed','closed'].includes(r.status)):requests;
  const viewedQuotes=filter==='pending'?pending:quotes;
  const viewedBookings=bookings.filter(b=>b.status!=='cancelled'&&(!filter||b.status===filter));
  const viewedDocs=filter==='attention'?attentionDocs:documents;
  const assets:Record<Tab,string>={overview:'performance',assistant:'assistant',sites:'properties',requests:'maintenance',schedule:'scheduling',contractors:'contractors',quotes:'quotations',reports:'reports',settings:'settings'};
  const formActions:Partial<Record<Tab,ModuleTileItem[]>>={
   sites:edit?[{id:'add-site',label:'Add a property or site',visualIcon:'properties',onSelect:()=>jump('business-form-add_site')}]:[],
   requests:edit?[{id:'new-request',label:'Create maintenance request',visualIcon:'maintenance',onSelect:()=>jump('business-form-create_request')}]:[],
   schedule:[{id:'plan',label:'Choose a maintenance request to schedule',visualIcon:'scheduling',onSelect:()=>switchTab('requests','records')}],
   contractors:[...(edit?[{id:'add-contractor',label:'Bring your own contractor',visualIcon:'contractors',onSelect:()=>jump('business-form-add_contractor')},...(contractors.length?[{id:'track-document',label:'Track a document',visualIcon:'documents',onSelect:()=>jump('business-form-track_document')}]:[])]:[]),{id:'documentation',label:'Documentation tracker',visualIcon:'documents',onSelect:()=>switchTab('contractors','documents')},...(edit&&orgId?[{id:'provider-directory',label:'Connect with an SCP provider',visualIcon:'contractors',href:businessProviderDirectoryHref(orgId)}]:[])],
   quotes:edit?(quoteRequests.length?[{id:'record-quote',label:'Record a quotation',visualIcon:'quotations',onSelect:()=>jump('business-form-record_quote')}]:[{id:'new-request',label:'Create a maintenance request first',visualIcon:'maintenance',onSelect:()=>switchTab('requests')}]):[],
   settings:role==='owner'?[{id:'add-member',label:'Add a team member',visualIcon:'team',onSelect:()=>jump('business-form-add_member')}]:[],
   reports:[{id:'export',label:'Download full maintenance report',visualIcon:'reports',onSelect:()=>exportCsv()}],
   assistant:[{id:'ask',label:'Send to Thabo',visualIcon:'assistant',onSelect:()=>jump('business-assistant-form')}]
  };
  const recordLabels:Partial<Record<Tab,string>>={sites:'View properties & sites',requests:'View maintenance requests',schedule:'View scheduling diary',contractors:'View your contractors',quotes:'View quotations',reports:'View report summary',settings:'View team access'};
  const functionTiles=[...(formActions[tab]??[]),...(recordLabels[tab]?[{id:'view-'+tab,label:recordLabels[tab]!,visualIcon:assets[tab],onSelect:()=>switchTab(tab,'records')}]:[])];
  const quickTiles:ModuleTileItem[]=[
    {id:'urgent',label:'Urgent requests',value:urgent.length,visualIcon:'maintenance',onSelect:()=>switchTab('requests','records','urgent')},
    {id:'approval',label:'Quotes awaiting approval',value:pending.length,visualIcon:'quotations',onSelect:()=>switchTab('quotes','records','pending')},
    {id:'overdue',label:'Overdue work',value:overdue.length,visualIcon:'scheduling',onSelect:()=>switchTab('requests','records','overdue')},
    {id:'spend',label:'Recorded spend',value:financialMoney(finance.recordedCents),visualIcon:'reports',onSelect:()=>switchTab('reports','records','paid')},
    {id:'invoices',label:'Outstanding invoices',value:financialMoney(finance.outstandingCents),description:finance.outstandingRequests.length+' with a remaining balance',visualIcon:'expenses',onSelect:()=>switchTab('reports','records','outstanding')},
  ];
  const reportRequests=filter==='paid'?finance.paidRequests:filter==='outstanding'?finance.outstandingRequests:requests.filter(r=>{const f=businessRequestFinance(r);return f.invoiced>0||f.paid>0;});

  async function askAssistant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!assistantInput.trim() || !orgId) return;
    const askedOrg = orgId;
    setAssistantBusy(true); setAssistantAnswer(''); setAssistantRecovery(null);
    try {
      const response=await fetch('/api/business/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ organisationId:orgId,question:assistantInput.trim(),history:assistantHistory.slice(-4) })});
      const payload=await response.json();
      if (assistantOrgRef.current !== askedOrg) return;
      if (response.ok) {
        setAssistantHistory(previous=>[...previous,{role:'user' as const,text:assistantInput.trim()},{role:'model' as const,text:String(payload.answer || '')}].slice(-8));
        setAssistantInput(''); setAssistantAnswer(''); setAssistantRecovery(null);
      } else {setAssistantRecovery(payload); setAssistantAnswer(payload.error || 'Could not answer right now.');}
    } catch { if (assistantOrgRef.current === askedOrg) setAssistantAnswer('The assistant is unavailable. Your workspace records are still here.'); }
    finally { if (assistantOrgRef.current === askedOrg) setAssistantBusy(false); }
  }

  function exportCsv() {
    const columns=['Site','Request','Category','Priority','Status','Estimated','Approved','Invoiced','Paid'];
    const cell=(v: unknown)=>`"${String(v??'').replaceAll('"','""')}"`;
    const rows=requests.map(r=>[sites.find(s=>s.id===r.site_id)?.name,r.title,r.category,r.priority,r.status,r.estimated_cost,r.approved_cost,r.invoice_cost,r.recorded_payment]);
    const csv=[columns,...rows].map(row=>row.map(cell).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='business-maintenance-report.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  return <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}>
    <BusinessWorkspaceHeader org={orgId} propertyAccess={['owner','manager','finance','viewer'].includes(role)} showFunctions={!!org}/>
    <div className={styles.shell}>
      {!org ? <>
        <div className={styles.intro+' '+styles.identity}><div><span className={styles.eyebrow}>SCP Business</span><h1>Start your business workspace.</h1><p>Register your organisation to keep properties and maintenance in one private place.</p></div></div>
        <RecordForm action="create_organisation" label="Create business workspace" onSaved={data=>{ if(typeof data==='string') router.replace(businessWorkspaceHref({org:data,tab:initialTab,focus:initialFocus,filter:initialFilter,site:initialSiteId})); }}>
          <h2>Organisation details</h2><label>Company name<input name="name" minLength={2} maxLength={140} required /></label><label>Industry<input name="industry" maxLength={100} placeholder="Property management" /></label>
          <p className={styles.fine}>Only you can access the new workspace. Add team members later in Business Settings.</p>
        </RecordForm>
      </> : <>
        <div className={styles.intro+' '+styles.identity}><div><span className={styles.eyebrow}>SCP Business · Commercial Command Centre</span><h1>{org.name}</h1><p>Manage properties, contractors, requests and bookings.</p><span className={styles.roleBadge}>{role} access</span></div>{organisations.length>1 && <select className={styles.switcher} aria-label="Business account" value={orgId} onChange={e=>router.push(businessWorkspaceHref({org:e.target.value,tab}))}>{organisations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select>}</div>
        <WorkspaceMenu visualIcons triggerId="business-functions-menu" scrollOnSelect={false} showLauncher launcherId="business-overview" title="Business workspace" activeId={tab} items={tabs.map(t=>({id:t.key,label:t.label,visualIcon:assets[t.key],onSelect:()=>switchTab(t.key)}))} workspaces={[...(['owner','manager','finance','viewer'].includes(role)?[{id:'property',label:'Property Management',href:`/business/property?org=${orgId}`}]:[]),{id:'projects',label:'My Projects',href:'/my-projects'},{id:'home',label:'Home',href:'/'}]}/>
        {tab!=='overview'&&functionTiles.length>0&&<div className={styles.actionTiles}><ModuleTiles label={`${tabs.find(t=>t.key===tab)?.label||'Workspace'} actions`} items={functionTiles} compact/></div>}
        {tab!=='overview' && businessSectionVisuals[tab] && <WorkspaceWelcome {...businessSectionVisuals[tab]} compact/>}
        {tab==='overview' && <>
          <WorkspaceWelcome goldAccent/>
          <ModuleTiles label="Business activity indicators" className={styles.metricTiles} compact items={([
 ['Properties & sites',sites.length,'sites','','records'],['Active requests',active.length,'requests','active','records'],['Urgent requests',urgent.length,'requests','urgent','records'],['Quotes awaiting approval',pending.length,'quotes','pending','records'],['Confirmed visits',bookings.filter(b=>b.status==='confirmed').length,'schedule','confirmed','records'],['Awaiting contractor reply',bookings.filter(b=>b.status==='pending').length,'schedule','pending','records'],['Work in progress',active.filter(r=>r.status==='in_progress').length,'requests','in-progress','records'],['Overdue',overdue.length,'requests','overdue','records'],['Completed jobs',requests.filter(r=>['completed','closed'].includes(r.status)).length,'requests','completed','records'],['Private contractors',contractors.length,'contractors','','records'],['Document records needing attention',documentsNeedingAttention,'contractors','attention','documents'],['Recorded payments',financialMoney(finance.recordedCents),'reports','paid','records'],['Outstanding invoices',financialMoney(finance.outstandingCents),'reports','outstanding','records']
 ] as [string,number|string,Tab,string,string][]).map(([label,value,destination,f,focus])=>({id:label,label,value,visualIcon:assets[destination],onSelect:()=>switchTab(destination,focus,f)}))}/><section className={styles.panel}><h2>Needs attention</h2>{urgent.length+pending.length+overdue.length===0?<div className={styles.empty}>No urgent requests, overdue work or outstanding quote approvals recorded.</div>:<div className={styles.recordGrid}>{[...urgent,...overdue.filter(r=>!urgent.includes(r))].slice(0,5).map(r=><BusinessRecordTile key={r.id} icon="maintenance" label={r.title} description={`${sites.find(s=>s.id===r.site_id)?.name||'Site'} · ${title(r.status)}`} status={r.priority} href={`/business/workspace/requests/${r.id}?org=${orgId}`}/>)}{pending.slice(0,5).map(q=><BusinessRecordTile key={q.id} icon="quotations" label="Quotation awaiting approval" description={`${q.contractor_name} · ${money(Number(q.amount))}`} href={`/business/workspace/requests/${q.request_id}?org=${orgId}#request-quotes`}/>)}</div>}</section>
        </>}
        {tab==='assistant' && <section className={styles.panel}><div className={styles.thaboIdentity}><span><ThaboAvatar size={56}/></span><div><span className={styles.eyebrow}>Business records · read-only</span><h2>Thabo · AI Operations Assistant</h2></div></div><p>Ask about maintenance, sites, contractors, quotations and recorded costs in this business. Live answers use your authorised workspace records and the existing AI allowance.</p>{orgId&&['owner','manager','finance','viewer'].includes(role)&&<p><a href={`/business/property?org=${encodeURIComponent(orgId)}&tab=assistant`}>Open Thabo · AI Property Manager for rental and property tasks →</a></p>}{assistantHistory.length>0&&<div className={styles.assistantThread}>{assistantHistory.map((turn,index)=><div key={index} className={turn.role==='user'?styles.assistantPrompt:styles.assistantReply}><strong>{turn.role==='user'?'You':assistantPersonalName}</strong><div className={styles.assistantMessage}>{turn.role==='model'?<ReactMarkdown skipHtml allowedElements={['p','strong','em','ul','ol','li','code','blockquote','h1','h2','h3','h4','br']} unwrapDisallowed>{turn.text}</ReactMarkdown>:turn.text}</div></div>)}</div>}<form id="business-assistant-form" tabIndex={-1} data-business-scroll-target className={styles.assistantForm} onSubmit={askAssistant}><label htmlFor="business-question">Your request</label><div><input id="business-question" value={assistantInput} onChange={e=>setAssistantInput(e.target.value)} maxLength={500} placeholder="Which requests need attention?" required /><button disabled={assistantBusy}>{assistantBusy?'Thinking…':'Send to Thabo'}</button></div></form>{assistantAnswer&&<div className={styles.alert}><p role="alert">{assistantAnswer}</p><PlanRecoveryLinks payload={assistantRecovery}/></div>}<h3 className={styles.quickHeading}>Quick answers &amp; records</h3><p className={styles.fine}>Live workspace totals. Tap to open the matching records without an AI call.</p><ModuleTiles label="Quick answers and records" compact items={quickTiles}/><p className={styles.fine}>The assistant cannot change records or approve spending. Use the request and quotation controls for those actions. It does not contact contractors.</p></section>}
        {tab==='sites' && <div className={styles.split}><section id="business-records-sites" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Properties & Sites</h2><div className={styles.recordGrid}>{sites.length?sites.map(s=><BusinessRecordTile key={s.id} icon="properties" label={s.name} description={`${s.address||'No address recorded'} · ${s.property_type}${s.reference?' · '+s.reference:''}`} href={`/business/workspace/sites/${s.id}?org=${orgId}`}/>):<div className={styles.empty}>No properties or sites registered.</div>}</div></section>{edit && <RecordForm action="add_site" organisationId={orgId} label="Add property or site"><h2>Add a site</h2><label>Name<input name="name" minLength={2} maxLength={140} required /></label><label>Address<input name="address" maxLength={300} /></label><div className={styles.formColumns}><label>Property type<select name="propertyType"><option>Residential</option><option>Commercial</option><option>School</option><option>Retail</option><option>Other</option></select></label><label>Unit or reference<input name="reference" maxLength={80} /></label></div><label>Property manager<input name="managerName" maxLength={100} /></label></RecordForm>}</div>}
        {tab==='requests' && <div className={styles.split}><section id="business-records-requests" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>{filter==='urgent'?'Urgent maintenance requests':filter==='overdue'?'Overdue maintenance requests':filter==='active'?'Active maintenance requests':filter==='in-progress'?'Work in progress':filter==='completed'?'Completed maintenance requests':'Maintenance Requests'}{filter?' · '+viewedRequests.length:''}</h2>{filter&&<div className={styles.actionTiles}><ModuleTiles label="Request views" compact items={[{id:'all',label:'Show all maintenance requests',visualIcon:'maintenance',onSelect:()=>switchTab('requests','records')}]}/></div>}<div className={styles.recordGrid}>{viewedRequests.length?viewedRequests.map(r=><BusinessRecordTile key={r.id} icon="maintenance" label={r.title} description={`${sites.find(s=>s.id===r.site_id)?.name||'Site'} · ${date(r.created_at)} · ${title(r.coordination)}${r.preferred_marketplace_provider_name?' · '+r.preferred_marketplace_provider_name+' (SCP preferred)':r.assigned_contractor_id?' · '+(contractors.find(c=>c.id===r.assigned_contractor_id)?.display_name||'Contractor assigned'):''}`} status={filter==='overdue'&&r.due_at?'Due '+date(r.due_at):filter==='urgent'?title(r.priority)+' · '+title(r.status):title(r.status)} href={`/business/workspace/requests/${r.id}?org=${orgId}`}/>):<div className={styles.empty}>No matching maintenance requests.</div>}</div></section>{edit && <RecordForm action="create_request" organisationId={orgId} label="Create maintenance request" onSaved={data=>{if(typeof data==='string'&&orgId)router.push(`/business/workspace/requests/${data}?org=${orgId}#request-bookings`);}}><h2>New request</h2>{!sites.length&&<div><p className={styles.fine}>Register a property or site before creating a request.</p><ModuleTiles compact label="Required site setup" items={[{id:'sites',label:'Add a property or site',onSelect:()=>switchTab('sites')}]}/></div>}<label>Property or site<select name="siteId" defaultValue={sites.some(s=>s.id===initialSiteId)?initialSiteId:''} required><option value="">Select site</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Short title<input name="title" minLength={3} maxLength={160} required /></label><label>Describe the work<textarea name="description" minLength={8} maxLength={4000} required /></label><div className={styles.formColumns}><label>Trade or category<input name="category" maxLength={80} placeholder="Electrician" /></label><label>Priority<select name="priority"><option value="planned">Planned</option><option value="urgent">Urgent</option><option value="emergency">Emergency</option></select></label></div><div className={styles.formColumns}><label>Due date (optional)<input name="dueAt" type="date" /></label><label>Initial estimate (ZAR, optional)<input name="estimatedCost" type="number" min="0" step="0.01" /></label></div><label>Coordination<select name="coordination"><option value="self_managed">Self-managed</option><option value="assisted">Assisted coordination</option><option value="managed">Managed coordination</option></select></label>{orgId&&<MaintenanceContractorPicker organisationId={orgId}/>}<p className={styles.fine}>Assisted and managed requests enter a human coordination queue. No contractor is contacted automatically.</p></RecordForm>}</div>}
        {tab==='schedule' && <section id="business-records-schedule" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Scheduling &amp; Diary</h2><p>Planned appointments, requests awaiting a contractor, and confirmed visits appear here. Open a maintenance request to add or change a booking.</p>
          {filter&&<div className={styles.actionTiles}><ModuleTiles label="Diary views" compact items={[{id:'all',label:'Show all visits',visualIcon:'scheduling',onSelect:()=>switchTab('schedule','records')}]}/></div>}
          <div className={styles.recordGrid}>{viewedBookings.length?viewedBookings.map(b=>{const r=requests.find(r=>r.id===b.request_id);const c=contractors.find(c=>c.id===b.contractor_id);return <BusinessRecordTile key={b.id} icon="scheduling" label={r?.title||'Maintenance job'} description={`${b.marketplace_provider_name?b.marketplace_provider_name+' (SCP)':c?.display_name||'Internal diary'} · ${formatBusinessBookingDate(b.starts_at,isDateOnlyBooking(b.starts_at,b.ends_at))}`} status={b.status==='diary'?'Diary only':b.status==='pending'?(b.delivery_status==='failed'?'Delivery unconfirmed':'Awaiting contractor'):b.status==='confirmed'?'Confirmed':b.status==='proposed'?(isDateOnlyBooking(b.starts_at,b.ends_at)?'New date proposed':'New time proposed'):b.status==='declined'?'Declined':b.status} href={`/business/workspace/requests/${b.request_id}?org=${orgId}#request-bookings`}/>;}):<div className={styles.empty}>No matching visits. Open a maintenance request to plan one.</div>}</div>
        </section>}
        {tab==='contractors' && <div className={styles.split}>
          <div><section id="business-records-contractors" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Your contractors</h2><p>These records stay private to your business. They are not listed in the public provider directory.</p><div className={styles.recordGrid}>{contractors.length?contractors.map(c=><BusinessRecordTile key={c.id} label={c.display_name} icon="contractors" description={`${c.trade||'General'} · ${c.contact_phone||c.contact_email||'Contact pending'}`} href={`/business/workspace/contractors/${c.id}?org=${orgId}`}/>):<div className={styles.empty}>Add the contractors you already trust.</div>}</div></section>
            <section id="business-records-documents" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Documentation tracker</h2><p>Track requested documentation without uploading sensitive files. A tracker entry is not verification or a compliance guarantee.</p>{filter==='attention'&&<div className={styles.actionTiles}><ModuleTiles label="Documentation views" items={[{id:'all',label:'Show all documentation records',visualIcon:'documents',onSelect:()=>switchTab('contractors','documents')}]} compact/></div>}<div className={styles.recordGrid}>{viewedDocs.length?viewedDocs.map(d=><BusinessRecordTile key={d.id} icon="documents" label={`${contractors.find(c=>c.id===d.contractor_id)?.display_name||'Contractor'} · ${title(d.document_type)}`} description={d.expires_on?`Expiry noted: ${date(d.expires_on)}`:'Expiry not recorded'} status={title(d.status)} href={contractors.some(c=>c.id===d.contractor_id)?`/business/workspace/contractors/${d.contractor_id}?org=${orgId}#contractor-documents`:undefined}/>):<div className={styles.empty}>No matching documentation requirements.</div>}</div></section></div>
          <div>{edit && <><RecordForm action="add_contractor" organisationId={orgId} label="Add private contractor"><h2>Bring your own contractor</h2><label>Name<input name="name" minLength={2} required /></label><label>Trade<input name="trade" placeholder="Plumbing" /></label><div className={styles.formColumns}><label>Email<input type="email" name="email" /></label><label>Phone<input type="tel" name="phone" /></label></div><label>Private notes<textarea name="notes" maxLength={1000} /></label><p className={styles.fine}>Adding a contact does not invite them or create a marketplace profile.</p></RecordForm>
            {contractors.length>0&&<RecordForm action="track_document" organisationId={orgId} label="Track document requirement"><h2>Track a document</h2><label>Contractor<select name="contractorId" required><option value="">Select contractor</option>{contractors.map(c=><option key={c.id} value={c.id}>{c.display_name}</option>)}</select></label><label>Document type<select name="documentType"><option value="qualification">Trade qualification</option><option value="registration">Registration</option><option value="insurance">Insurance</option><option value="health_safety">Health & safety</option><option value="work_authorisation">Work authorisation</option><option value="reference">Reference</option><option value="other">Other</option></select></label><label>Expiry date, if known<input name="expiresOn" type="date" /></label><p className={styles.fine}>Status begins as “Not submitted”. Sensitive files are not collected here.</p></RecordForm>}</>}</div>
        </div>}
        {tab==='quotes' && <div className={styles.split}><section id="business-records-quotes" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>{filter==='pending'?'Quotes awaiting approval · '+viewedQuotes.length:'Quotations & Approvals'}</h2><p>To request a price today, contact a contractor in your directory or find an SCP provider. After they give you a quotation, record the amount here. An authorised owner, manager or finance member can approve or reject it. Sending a formal quotation request automatically is not yet supported.</p>{filter&&<div className={styles.actionTiles}><ModuleTiles label="Quotation views" items={[{id:'all',label:'Show all quotations',visualIcon:'quotations',onSelect:()=>switchTab('quotes','records')}]} compact/></div>}<div className={styles.actionTiles}><ModuleTiles compact label="Find a contractor to request a quote" items={[{id:"contact-for-quote",label:"Contact a contractor for a price",visualIcon:"contractors",onSelect:()=>switchTab("contractors","records")}]} /></div><div className={styles.recordGrid}>{viewedQuotes.length?viewedQuotes.map(q=><BusinessRecordTile key={q.id} icon="quotations" label={q.contractor_name+' · '+money(Number(q.amount))} description={`${requests.find(r=>r.id===q.request_id)?.title||'Maintenance request'} · ${date(q.created_at)}`} status={title(q.status)} href={`/business/workspace/requests/${q.request_id}?org=${orgId}#request-quotes`}/>):<div className={styles.empty}>No matching quotations recorded.</div>}</div>{!approve && <p className={styles.fine}>Your role cannot authorise expenditure.</p>}</section>{edit && quoteRequests.length>0 && <RecordForm action="record_quote" organisationId={orgId} label="Record quotation"><h2>Record a quotation</h2><label>Maintenance request<select name="requestId" required defaultValue=""><option value="">Select request</option>{quoteRequests.map(r=><option key={r.id} value={r.id}>{r.title} · {sites.find(s=>s.id===r.site_id)?.name}</option>)}</select></label><label>Contractor name<input name="contractorName" required minLength={2} maxLength={140} /></label><label>Quoted amount (ZAR)<input name="amount" type="number" min="0" step="0.01" required /></label><label>Notes<textarea name="notes" maxLength={2000} /></label><p className={styles.fine}>This records a received quotation for approval. It does not authorise expenditure.</p></RecordForm>}</div>}
        {tab==='reports' && <section id="business-records-reports" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>{filter==='outstanding'?'Outstanding invoices':filter==='paid'?'Recorded payments':'Maintenance activity report'}</h2>
        <ModuleTiles label="Financial record views" compact activeId={filter||'all'} items={[
          {id:'paid',label:'Recorded spend',value:financialMoney(finance.recordedCents),visualIcon:'reports',onSelect:()=>switchTab('reports','records','paid')},
          {id:'outstanding',label:'Outstanding invoices',value:financialMoney(finance.outstandingCents),visualIcon:'expenses',onSelect:()=>switchTab('reports','records','outstanding')},
          {id:'all',label:'All invoice and payment records',visualIcon:'documents',onSelect:()=>switchTab('reports','records')}
        ]}/>
        <p>{filter==='outstanding'?finance.outstandingRequests.length+' maintenance request(s) with an unpaid invoiced balance. Approved costs without an invoice are excluded.':filter==='paid'?finance.paidRequests.length+' maintenance request(s) with a recorded payment. This excludes estimates and unpaid invoices.':requests.length+' maintenance request(s) across '+sites.length+' site(s).'}</p>
        {filter==='outstanding'&&<p className={styles.fine}>Invoice due dates are not recorded in this workspace yet, so outstanding balances are not classified as overdue.</p>}
        <div className={styles.recordGrid}>{reportRequests.length?reportRequests.map(r=>{const f=businessRequestFinance(r);return <BusinessRecordTile key={r.id} icon={filter==='outstanding'?'expenses':'reports'} label={r.title} description={`${sites.find(s=>s.id===r.site_id)?.name||'Site'} · Invoiced: ${r.invoice_cost===null?'Not recorded':financialMoney(f.invoiced)} · Paid: ${r.recorded_payment===null?'Not recorded':financialMoney(f.paid)}`} status={filter==='outstanding'?'Outstanding: '+financialMoney(f.outstanding):filter==='paid'?'Recorded paid: '+financialMoney(f.paid):f.outstanding>0?'Outstanding: '+financialMoney(f.outstanding):'No outstanding invoice balance'} href={`/business/workspace/requests/${r.id}?org=${orgId}#request-costs`}/>;}):<div className={styles.empty}>{filter==='outstanding'?'No outstanding invoice balances recorded.':filter==='paid'?'No payments recorded.':'No invoice or payment records yet.'}</div>}</div>
        <p className={styles.fine}>Estimated, approved, invoiced and paid amounts appear in separate CSV columns. Only recorded payments count as spend here.</p><ModuleTiles label="Export report" compact items={[{id:'reports',label:'Download full maintenance CSV',onSelect:exportCsv}]}/></section>}
        {tab==='settings' && <div className={styles.split}><section id="business-records-settings" tabIndex={-1} data-business-scroll-target className={styles.panel}><h2>Business Settings</h2><p>{org.name} · {org.industry}</p><p>Current role: {role}. Only the owner can add an existing, verified account to this business.</p><h2>Team access</h2><div className={styles.recordGrid}>{memberships.filter(m=>m.organisation_id===orgId).map(m=><BusinessRecordTile key={m.user_id} icon="team" label={m.user_id===userId?'You':`Account ${m.user_id.slice(0,8)}`} status={title(m.role)}/>)}</div></section>{role==='owner' && <RecordForm action="add_member" organisationId={orgId} label="Add team member"><h2>Add an existing account</h2><label>Verified account email<input name="email" type="email" required /></label><label>Role<select name="role"><option value="manager">Property or Operations Manager</option><option value="coordinator">Maintenance Coordinator</option><option value="finance">Finance or Approvals User</option><option value="viewer">Read-only User</option></select></label><p className={styles.fine}>Ask the person to sign in and verify their email first. Access to your company data begins when you add them.</p></RecordForm>}</div>}
      </>}
    </div>
  </main>;
}
