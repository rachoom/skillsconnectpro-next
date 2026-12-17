'use client';
import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import {WorkspaceWelcome} from '@/components/WorkspaceWelcome';
import {businessSectionVisuals} from '@/services/businessVisuals';

import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { BusinessBooking, BusinessContractor, BusinessDocument, BusinessMember, BusinessOrg, BusinessQuote, BusinessRequest, BusinessSite } from './types';
import styles from './workspace.module.css';

type Props = { userId: string; memberships: BusinessMember[]; organisations: BusinessOrg[]; sites: BusinessSite[]; contractors: BusinessContractor[]; documents: BusinessDocument[]; requests: BusinessRequest[]; quotes: BusinessQuote[]; bookings: BusinessBooking[]; initialTab: string; initialOrgId?: string; initialSiteId?: string };
type Tab = 'overview' | 'assistant' | 'sites' | 'requests' | 'schedule' | 'contractors' | 'quotes' | 'reports' | 'settings';
const tabs: { key: Tab; label: string }[] = [
  { key:'overview', label:'Overview' }, { key:'assistant', label:'Operations Assistant' }, { key:'sites', label:'Properties & Sites' },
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
  return <form id={`business-form-${action}`} className={styles.form} onSubmit={submit}>{children}{error && <p role="alert" className={styles.alert}>{error}</p>}{success && <p role="status" className={styles.success}>{success}</p>}<button disabled={busy}>{busy?'Saving…':label}</button></form>;
}

export function BusinessWorkspace({ userId, memberships, organisations, sites, contractors, documents, requests, quotes, bookings, initialTab, initialOrgId, initialSiteId }: Props) {
  const router = useRouter();
  const [tab,setTab] = useState<Tab>(tabs.some(t=>t.key===initialTab) ? initialTab as Tab : 'overview');
  const [question,setQuestion] = useState('');
  const [assistantInput,setAssistantInput] = useState('');
  const [assistantAnswer,setAssistantAnswer] = useState('');
  const [assistantHistory,setAssistantHistory] = useState<{role:'user'|'model';text:string}[]>([]);
  const [assistantBusy,setAssistantBusy] = useState(false);
  const currentMembership = memberships.find(m => m.organisation_id===initialOrgId) ?? memberships[0];
  const org = organisations.find(o=>o.id===currentMembership?.organisation_id);
  const orgId = org?.id;
  const assistantOrgRef = useRef(orgId);
  const [assistantOrg,setAssistantOrg] = useState(orgId);
  if (assistantOrg !== orgId) {
    assistantOrgRef.current = orgId;
    setAssistantOrg(orgId); setAssistantHistory([]); setAssistantInput(''); setAssistantAnswer(''); setAssistantBusy(false); setQuestion('');
  }
  const role = currentMembership?.role || '';
  const edit = ['owner','manager','coordinator'].includes(role);
  const approve = ['owner','manager','finance'].includes(role);
  const active = requests.filter(r=>!['completed','closed','cancelled'].includes(r.status));
  const urgent = active.filter(r=>['urgent','emergency'].includes(r.priority));
  const pending = quotes.filter(q=>q.status==='submitted');
  const overdue = active.filter(r=>r.due_at && new Date(r.due_at).getTime()<Date.now());
  const recorded = requests.reduce((sum,r)=>sum+Number(r.recorded_payment||0),0);
  const documentsNeedingAttention=documents.filter(d=>d.status==='not_submitted'||d.status==='expired'||(d.expires_on && new Date(d.expires_on)<new Date())).length;
  const switchTab = (next: Tab) => { setTab(next); window.history.replaceState(null,'',`/business/workspace?org=${orgId || ''}&tab=${next}`); };
  const answer = question==='urgent' ? `${urgent.length} urgent or emergency request${urgent.length===1?'':'s'} in this workspace.`
    : question==='approval' ? `${pending.length} quotation${pending.length===1?'':'s'} awaiting an authorised decision.`
    : question==='overdue' ? `${overdue.length} request${overdue.length===1?'':'s'} past the recorded due date.`
    : question==='spend' ? `${money(recorded)} in recorded payments. This excludes estimates, quotes and unpaid invoices.` : '';

  async function askAssistant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!assistantInput.trim() || !orgId) return;
    const askedOrg = orgId;
    setAssistantBusy(true); setAssistantAnswer('');
    try {
      const response=await fetch('/api/business/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ organisationId:orgId,question:assistantInput.trim(),history:assistantHistory.slice(-4) })});
      const payload=await response.json();
      if (assistantOrgRef.current !== askedOrg) return;
      if (response.ok) {
        setAssistantHistory(previous=>[...previous,{role:'user' as const,text:assistantInput.trim()},{role:'model' as const,text:String(payload.answer || '')}].slice(-8));
        setAssistantInput(''); setAssistantAnswer('');
      } else setAssistantAnswer(payload.error || 'Could not answer right now.');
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
    <header className={styles.header}><div className={styles.headerInner}><Link className={styles.brand} href="/business"><span className={styles.mark}>S</span> SCP Business</Link><div className={styles.headerLinks}><Link href="/business/demo">Explore demo</Link><Link href="/">Home</Link><Link href="/my-projects">My Projects</Link></div></div></header>
    <div className={styles.shell}>
      {!org ? <>
        <div className={styles.intro}><div><span className={styles.eyebrow}>Commercial pilot</span><h1>Start your business workspace.</h1><p>Register your organisation to keep properties and maintenance in one private place.</p></div></div>
        <RecordForm action="create_organisation" label="Create business workspace" onSaved={data=>{ if(typeof data==='string') router.replace(`/business/workspace?org=${data}`); }}>
          <h2>Organisation details</h2><label>Company name<input name="name" minLength={2} maxLength={140} required /></label><label>Industry<input name="industry" maxLength={100} placeholder="Property management" /></label>
          <p className={styles.fine}>Only you can access the new workspace. Add team members later in Business Settings.</p>
        </RecordForm>
      </> : <>
        <div className={styles.intro}><div><span className={styles.eyebrow}>Commercial Command Centre · {role}</span><h1>{org.name}</h1><p>One clear view of your maintenance operations.</p></div>{organisations.length>1 && <select className={styles.switcher} aria-label="Business account" value={orgId} onChange={e=>router.push(`/business/workspace?org=${e.target.value}`)}>{organisations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select>}</div>
        <WorkspaceMenu visualIcons showLauncher title="Business workspace" activeId={tab} items={tabs.map(t=>({id:t.key,label:t.label,visualIcon:t.key==='schedule'?'scheduling':undefined,onSelect:()=>switchTab(t.key)}))} workspaces={[...(['owner','manager','finance','viewer'].includes(role)?[{id:'property',label:'Property Management',href:`/business/property?org=${orgId}`}]:[]),{id:'projects',label:'My Projects',href:'/my-projects'},{id:'home',label:'Home',href:'/'}]}/>
        {tab!=='overview' && businessSectionVisuals[tab] && <WorkspaceWelcome {...businessSectionVisuals[tab]} compact/>}
        {tab==='overview' && <>
          <WorkspaceWelcome/>
          <div className={styles.grid}>
            {([['Properties & sites',sites.length,'sites'],['Active requests',active.length,'requests'],['Urgent requests',urgent.length,'requests'],['Quotes awaiting approval',pending.length,'quotes'],['Confirmed visits',bookings.filter(b=>b.status==='confirmed').length,'schedule'],['Awaiting contractor reply',bookings.filter(b=>b.status==='pending').length,'schedule'],['Work in progress',active.filter(r=>r.status==='in_progress').length,'requests'],['Overdue',overdue.length,'requests'],['Completed jobs',requests.filter(r=>['completed','closed'].includes(r.status)).length,'requests'],['Private contractors',contractors.length,'contractors'],['Document records needing attention',documentsNeedingAttention,'contractors'],['Recorded payments',money(recorded),'reports']] as [string,number|string,Tab][]).map(([label,value,destination])=><a href={`#${destination}`} onClick={e=>{e.preventDefault();switchTab(destination);}} className={styles.metric} key={label}><span>{label} ↗</span><strong>{value}</strong></a>)}
          </div><section className={styles.panel}><h2>Needs attention</h2>{urgent.length+pending.length+overdue.length===0?<div className={styles.empty}>No urgent requests, overdue work or outstanding quote approvals recorded.</div>:<div className={styles.list}>{[...urgent,...overdue.filter(r=>!urgent.includes(r))].slice(0,5).map(r=><Link className={styles.row} href={`/business/workspace/requests/${r.id}?org=${orgId}`} key={r.id}><span><strong>{r.title}</strong><small>{sites.find(s=>s.id===r.site_id)?.name} · {title(r.status)}</small></span><span className={styles.badge}>{r.priority}</span></Link>)}{pending.slice(0,5).map(q=><Link className={styles.row} href={`/business/workspace/requests/${q.request_id}?org=${orgId}`} key={q.id}><span><strong>Quotation awaiting approval</strong><small>{q.contractor_name} · {money(Number(q.amount))}</small></span><span className={styles.badge}>Review →</span></Link>)}</div>}</section>
        </>}
        {tab==='assistant' && <section className={styles.panel}><span className={styles.eyebrow}>Business records · read-only</span><h2>Intelligent AI Operations Assistant</h2><p>Ask about maintenance, sites, contractors, quotations and recorded costs in this business. Live answers use your authorised workspace records and the existing AI allowance.</p>{assistantHistory.length>0&&<div className={styles.assistantThread}>{assistantHistory.map((turn,index)=><div key={index} className={turn.role==='user'?styles.assistantPrompt:styles.assistantReply}><strong>{turn.role==='user'?'You':'Operations Assistant'}</strong><div>{turn.text}</div></div>)}</div>}<form className={styles.assistantForm} onSubmit={askAssistant}><label htmlFor="business-question">Your question</label><div><input id="business-question" value={assistantInput} onChange={e=>setAssistantInput(e.target.value)} maxLength={500} placeholder="Which requests need attention?" required /><button disabled={assistantBusy}>{assistantBusy?'Thinking…':'Ask assistant'}</button></div></form>{assistantAnswer&&<p role="alert" className={styles.alert}>{assistantAnswer}</p>}<p className={styles.fine}>Quick answers from the current page (available without an AI call)</p><div className={styles.actions}>{[['urgent','Urgent requests'],['approval','Quotes awaiting approval'],['overdue','Overdue work'],['spend','Recorded spend']].map(([key,label])=><button key={key} onClick={()=>setQuestion(key)}>{label}</button>)}</div>{answer && <p role="status" className={styles.success}>{answer}</p>}<p className={styles.fine}>The assistant cannot change records or approve spending. Use the request and quotation controls for those actions. It does not contact contractors.</p></section>}
        {tab==='sites' && <div className={styles.split}><section className={styles.panel}><h2>Properties & Sites</h2><div className={styles.list}>{sites.length?sites.map(s=><Link className={styles.row} key={s.id} href={`/business/workspace/sites/${s.id}?org=${orgId}`}><span><strong>{s.name}</strong><small>{s.address || 'No address recorded'} · {s.property_type}{s.reference?` · ${s.reference}`:''}</small></span><span className={styles.badge}>Open →</span></Link>):<div className={styles.empty}>Add your first property, building or branch to begin.</div>}</div></section>{edit && <RecordForm action="add_site" organisationId={orgId} label="Add property or site"><h2>Add a site</h2><label>Name<input name="name" minLength={2} maxLength={140} required /></label><label>Address<input name="address" maxLength={300} /></label><div className={styles.formColumns}><label>Property type<select name="propertyType"><option>Residential</option><option>Commercial</option><option>School</option><option>Retail</option><option>Other</option></select></label><label>Unit or reference<input name="reference" maxLength={80} /></label></div><label>Property manager<input name="managerName" maxLength={100} /></label></RecordForm>}</div>}
        {tab==='requests' && <div className={styles.split}><section className={styles.panel}><h2>Maintenance Requests</h2><div className={styles.list}>{requests.length?requests.map(r=><Link key={r.id} href={`/business/workspace/requests/${r.id}?org=${orgId}`} className={styles.row}><span><strong>{r.title}</strong><small>{sites.find(s=>s.id===r.site_id)?.name} · {date(r.created_at)} · {title(r.coordination)}</small></span><span className={styles.badge}>{title(r.status)}</span></Link>):<div className={styles.empty}>No maintenance requests yet. Create one for a registered site.</div>}</div></section>{edit && <RecordForm action="create_request" organisationId={orgId} label="Create maintenance request"><h2>New request</h2><label>Property or site<select name="siteId" defaultValue={sites.some(s=>s.id===initialSiteId)?initialSiteId:''} required><option value="">Select site</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Short title<input name="title" minLength={3} maxLength={160} required /></label><label>Describe the work<textarea name="description" minLength={8} maxLength={4000} required /></label><div className={styles.formColumns}><label>Trade or category<input name="category" maxLength={80} placeholder="Electrician" /></label><label>Priority<select name="priority"><option value="planned">Planned</option><option value="urgent">Urgent</option><option value="emergency">Emergency</option></select></label></div><div className={styles.formColumns}><label>Due date (optional)<input name="dueAt" type="date" /></label><label>Initial estimate (ZAR, optional)<input name="estimatedCost" type="number" min="0" step="0.01" /></label></div><label>Coordination<select name="coordination"><option value="self_managed">Self-managed</option><option value="assisted">Assisted coordination</option><option value="managed">Managed coordination</option></select></label><p className={styles.fine}>Assisted and managed requests enter a human coordination queue during the pilot. No contractor is contacted automatically.</p></RecordForm>}</div>}
        {tab==='schedule' && <section className={styles.panel}><h2>Scheduling &amp; Diary</h2><p>Planned appointments, requests awaiting a contractor, and confirmed visits appear here. Open a maintenance request to add or change a booking.</p>
          <div className={styles.list}>{bookings.filter(b=>b.status!=='cancelled').length?bookings.filter(b=>b.status!=='cancelled').map(b=>{const r=requests.find(r=>r.id===b.request_id);const c=contractors.find(c=>c.id===b.contractor_id);return <Link key={b.id} className={styles.row} href={`/business/workspace/requests/${b.request_id}?org=${orgId}`}><span><strong>{r?.title||'Maintenance job'} · {c?.display_name||'Internal diary'}</strong><small>{new Intl.DateTimeFormat('en-ZA',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Johannesburg'}).format(new Date(b.starts_at))} · {b.status==='diary'?'Diary only':b.status==='pending'?'Awaiting contractor':b.status==='confirmed'?'Confirmed':b.status==='proposed'?'New time proposed':b.status==='declined'?'Declined':b.status}</small></span><span className={styles.badge}>Open ↗</span></Link>}):<div className={styles.empty}>No visits planned yet. Open a maintenance request and choose Save to Diary or Send Booking Request.</div>}</div>
        </section>}
        {tab==='contractors' && <div className={styles.split}>
          <div><section className={styles.panel}><h2>Your contractors</h2><p>These records stay private to your business. They are not listed in the public provider directory.</p><div className={styles.list}>{contractors.length?contractors.map(c=><Link key={c.id} href={`/business/workspace/contractors/${c.id}?org=${orgId}`} className={styles.row}><span><strong>{c.display_name}</strong><small>{c.trade} · {c.contact_phone || c.contact_email || 'Contact pending'}</small></span><span className={styles.badge}>Open →</span></Link>):<div className={styles.empty}>Add the contractors you already trust.</div>}</div></section>
            <section className={styles.panel}><h2>Documentation tracker</h2><p>Track requested documentation without uploading sensitive files during the pilot. A tracker entry is not verification or a compliance guarantee.</p><div className={styles.list}>{documents.length?documents.map(d=><div key={d.id} className={styles.row}><span><strong>{contractors.find(c=>c.id===d.contractor_id)?.display_name} · {title(d.document_type)}</strong><small>{d.expires_on?`Expiry noted: ${date(d.expires_on)}`:'Expiry not recorded'}</small></span><span className={styles.badge}>{title(d.status)}</span></div>):<div className={styles.empty}>No documentation requirements tracked.</div>}</div></section></div>
          <div>{edit && <><RecordForm action="add_contractor" organisationId={orgId} label="Add private contractor"><h2>Bring your own contractor</h2><label>Name<input name="name" minLength={2} required /></label><label>Trade<input name="trade" placeholder="Plumbing" /></label><div className={styles.formColumns}><label>Email<input type="email" name="email" /></label><label>Phone<input type="tel" name="phone" /></label></div><label>Private notes<textarea name="notes" maxLength={1000} /></label><p className={styles.fine}>Adding a contact does not invite them or create a marketplace profile.</p></RecordForm>
            {contractors.length>0&&<RecordForm action="track_document" organisationId={orgId} label="Track document requirement"><h2>Track a document</h2><label>Contractor<select name="contractorId" required><option value="">Select contractor</option>{contractors.map(c=><option key={c.id} value={c.id}>{c.display_name}</option>)}</select></label><label>Document type<select name="documentType"><option value="qualification">Trade qualification</option><option value="registration">Registration</option><option value="insurance">Insurance</option><option value="health_safety">Health & safety</option><option value="work_authorisation">Work authorisation</option><option value="reference">Reference</option><option value="other">Other</option></select></label><label>Expiry date, if known<input name="expiresOn" type="date" /></label><p className={styles.fine}>Status begins as “Not submitted”. Sensitive files are not collected here.</p></RecordForm>}</>}</div>
        </div>}
        {tab==='quotes' && <div className={styles.split}><section className={styles.panel}><h2>Quotations & Approvals</h2><p>Creating a maintenance request does not create a quotation. Record the amount after a contractor supplies one, then an authorised user can review it. No contractor is contacted automatically.</p><div className={styles.list}>{quotes.length?quotes.map(q=><Link key={q.id} className={styles.row} href={`/business/workspace/requests/${q.request_id}?org=${orgId}`}><span><strong>{q.contractor_name} · {money(Number(q.amount))}</strong><small>{requests.find(r=>r.id===q.request_id)?.title || 'Maintenance request'} · {date(q.created_at)}</small></span><span className={styles.badge}>{title(q.status)} →</span></Link>):<div className={styles.empty}>{requests.length ? 'No quotations recorded yet. Select a request here to record the first quote.' : 'Create a maintenance request first. A quote can then be recorded against it.'}</div>}</div>{!approve && <p className={styles.fine}>Your role cannot authorise expenditure.</p>}</section>{edit && requests.length>0 && <RecordForm action="record_quote" organisationId={orgId} label="Record quotation"><h2>Record a quotation</h2><label>Maintenance request<select name="requestId" required defaultValue=""><option value="">Select request</option>{requests.filter(r=>!['closed','cancelled'].includes(r.status)).map(r=><option key={r.id} value={r.id}>{r.title} · {sites.find(s=>s.id===r.site_id)?.name}</option>)}</select></label><label>Contractor name<input name="contractorName" required minLength={2} maxLength={140} /></label><label>Quoted amount (ZAR)<input name="amount" type="number" min="0" step="0.01" required /></label><label>Notes<textarea name="notes" maxLength={2000} /></label><p className={styles.fine}>This records a received quotation for approval. It does not authorise expenditure.</p></RecordForm>}</div>}
        {tab==='reports' && <section className={styles.panel}><h2>Maintenance activity report</h2><p>{requests.length} recorded request{requests.length===1?'':'s'} across {sites.length} site{sites.length===1?'':'s'}. Recorded payments: {money(recorded)}.</p><p className={styles.fine}>Estimated, approved, invoiced and paid amounts appear in separate CSV columns. Only recorded payments count as spend here.</p><button className={styles.button} onClick={exportCsv}>Download CSV</button></section>}
        {tab==='settings' && <div className={styles.split}><section className={styles.panel}><h2>Business Settings</h2><p>{org.name} · {org.industry}</p><p>Current role: {role}. Only the owner can add an existing, verified account to this business.</p><h2>Team access</h2>{memberships.filter(m=>m.organisation_id===orgId).map(m=><div className={styles.row} key={m.user_id}><span><strong>{m.user_id===userId?'You':`Account ${m.user_id.slice(0,8)}`}</strong><small>{title(m.role)}</small></span></div>)}</section>{role==='owner' && <RecordForm action="add_member" organisationId={orgId} label="Add team member"><h2>Add an existing account</h2><label>Verified account email<input name="email" type="email" required /></label><label>Role<select name="role"><option value="manager">Property or Operations Manager</option><option value="coordinator">Maintenance Coordinator</option><option value="finance">Finance or Approvals User</option><option value="viewer">Read-only User</option></select></label><p className={styles.fine}>Ask the person to sign in and verify their email first. Access to your company data begins when you add them.</p></RecordForm>}</div>}
      </>}
    </div>
  </main>;
}
