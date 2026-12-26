'use client';
import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import Image from 'next/image';
import {ArrowRight,ArrowUpRight,CheckCircle2,PlayCircle,ShieldCheck} from 'lucide-react';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import styles from './demo.module.css';

const stages = [
  { name:'Request received', body:'Create a maintenance request for a leaking pipe at Unit 14, Riverview Court.', action:'Create sample request' },
  { name:'Assessment', body:'Assess the issue and record its priority. The assistant can suggest a priority, while a person decides what to do.', action:'Record assessment' },
  { name:'Contractor identified', body:'Select one of the company’s fictional preferred contractors. This does not send an invitation.', action:'Assign sample contractor' },
  { name:'Quotation received', body:'Record the amount supplied by the contractor. A quotation is separate from an initial estimate.', action:'Record sample quote' },
  { name:'Approval', body:'An authorised manager explicitly approves the fictional quotation before work is scheduled.', action:'Approve sample quote' },
  { name:'Scheduled', body:'Set a visit date after approval. Scheduling here does not contact a real contractor.', action:'Schedule sample visit' },
  { name:'Completion', body:'Record a completion note after the visit. The example then appears in the site’s maintenance history.', action:'Record sample completion' },
  { name:'Maintenance history', body:'Review the completed job on Riverview Court’s fictional property record.', action:'Add to sample history' },
] as const;

/** Match all eight workflow stages with their approved premium gold icon assets. */
const workflowIcons = [
  'maintenance', // Request received
  'inspections', // Assessment
  'contractors', // Contractor identified
  'quotations', // Quotation received
  'documents', // Approval
  'scheduling', // Scheduled
  'performance', // Completion
  'reports', // Maintenance history
] as const;

const sampleSites = [
  { name:'Riverview Court', detail:'24 residential units · Unit 14 leak', active:true },
  { name:'Market Square', detail:'Retail site · no open work', active:false },
  { name:'Oakfield Offices', detail:'Office building · no open work', active:false },
];
const sampleContractors = [
  { name:'Mpho Plumbing', trade:'Plumbing', availability:'Sample preferred contractor' },
  { name:'Lebo Maintenance', trade:'General maintenance', availability:'Sample alternative' },
];
const defaultVisit = () => { const day=new Date(); day.setDate(day.getDate()+2); return day.toISOString().slice(0,10); };
const rand = (amount:number) => new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',minimumFractionDigits:2,maximumFractionDigits:2}).format(amount);

export function BusinessDemo() {
  const [ready,setReady] = useState(false);
  useEffect(()=>setReady(true),[]);
  const [step,setStep] = useState(0);
  const [progress,setProgress] = useState(-1);
  const [priority,setPriority] = useState('Urgent');
  const [contractor,setContractor] = useState(sampleContractors[0].name);
  const [quote,setQuote] = useState(2450);
  const [visit,setVisit] = useState(defaultVisit);
  const [completion,setCompletion] = useState('Pipe repaired, leak tested, and the work area cleared.');
  const [assistantAnswer,setAssistantAnswer] = useState('');
  const [notice,setNotice] = useState('');
  const [showHistory,setShowHistory] = useState(false);
  const [selectedSite,setSelectedSite] = useState('Riverview Court');
  const [selectedContractor,setSelectedContractor] = useState<string | null>(null);

  function move(to:number) { setStep(Math.max(0,Math.min(stages.length-1,to))); setNotice(''); }
  function restart() { setStep(0); setProgress(-1); setPriority('Urgent'); setContractor(sampleContractors[0].name); setQuote(2450); setVisit(defaultVisit()); setCompletion('Pipe repaired, leak tested, and the work area cleared.'); setAssistantAnswer(''); setShowHistory(false); setSelectedSite('Riverview Court'); setSelectedContractor(null); setNotice('Sample reset. Start by creating the request.'); }
  function record(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (progress !== step-1) return;
    if (step===3 && (!Number.isFinite(quote) || quote<=0)) { setNotice('Enter a quoted amount greater than zero.'); return; }
    if (step===5 && !visit) { setNotice('Choose a visit date.'); return; }
    if (step===6 && completion.trim().length<8) { setNotice('Add a short completion note.'); return; }
    setProgress(step); setAssistantAnswer('');
    if (step===7) { setShowHistory(true); setNotice('The completed job is now in the fictional site history.'); }
    else { setNotice(`${stages[step].name} recorded in the fictional workflow.`); setStep(step+1); }
  }
  function ask(topic:'attention'|'quote'|'contractor') {
    const reply = topic==='attention'
      ? progress<0 ? 'The Unit 14 leak is still a draft. Create the sample request to begin.' : progress<1 ? 'Unit 14 needs an assessment.' : progress<4 ? `Unit 14 is ${priority.toLowerCase()}. ${progress<2?'Assign a contractor next.':progress<3?'Record the contractor’s quotation next.':'The quotation needs an authorised approval.'}` : progress<6 ? 'The approved repair is ready for scheduling or completion.' : 'The repair is completed in this fictional example.'
      : topic==='quote' ? progress<3 ? 'No quotation has been recorded. A maintenance request does not generate a quotation automatically.' : progress<4 ? `${contractor} quoted ${rand(quote)}. An authorised manager must approve it.` : `${rand(quote)} was approved in this fictional workflow. No payment was recorded.`
        : progress<2 ? 'No contractor has been assigned yet. Open Step 3 to choose a preferred contractor.' : `${contractor} is the selected fictional contractor. No real invitation or message was sent.`;
    setAssistantAnswer(reply);
  }
  const nextRequired=progress+1;
  const completed=progress>=0;
  const completedSteps=Math.max(0,progress+1);
  return <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}>
    <header className={styles.header}><div className={styles.headerInner}>
      <Link className={styles.brand} href="/business" aria-label="Skills Connect Pro Business home"><span className={styles.mark}><Image src="/images/business/icons/workspace.webp" alt="" width={240} height={192} unoptimized /></span><span className={styles.brandCopy}><small>SKILLS CONNECT PRO</small><strong>SCP Business</strong></span></Link>
      <nav aria-label="Business demonstration navigation"><Link className={styles.navQuiet} href="/business#enquire">Discuss a setup</Link><Link className={styles.navPrimary} href="/business/workspace">Open workspace <ArrowUpRight size={17} aria-hidden="true"/></Link></nav>
    </div></header>
    {!ready&&<p className={styles.loading} role="status">Preparing interactive demo…</p>}
    <div className={styles.shell} inert={!ready} aria-busy={!ready}>
      <section className={styles.hero} aria-labelledby="demo-title">
        <div className={styles.heroVisual} aria-hidden="true"><Image src="/images/business/business-hero-team.webp" alt="" fill priority sizes="(max-width: 760px) 100vw, 50vw"/></div>
        <div className={styles.heroCopy}>
          <span className={styles.heroEyebrow}><span className={styles.heroDot} aria-hidden="true"/> SCP BUSINESS · INTERACTIVE WALKTHROUGH</span>
          <h1 id="demo-title">From first request <span>to finished repair.</span></h1>
          <p>Discover how property teams coordinate a maintenance job, manage quotations and record every decision—<strong>all in one connected workspace.</strong></p>
          <div className={styles.heroActions}>
            <button type="button" className={styles.primary} onClick={()=>{move(nextRequired);document.getElementById('stage-panel')?.scrollIntoView({behavior:'smooth',block:'start'});}}><PlayCircle size={19} aria-hidden="true"/>{completedSteps===stages.length?'Review the walkthrough':completedSteps>0?'Continue walkthrough':'Start walkthrough'}<ArrowRight size={17} aria-hidden="true"/></button>
            <Link className={styles.heroSecondary} href="/business/workspace">Explore live workspace <ArrowUpRight size={17} aria-hidden="true"/></Link>
          </div>
          <div className={styles.heroAssurance}><span><ShieldCheck size={16} aria-hidden="true"/> Fictional example only</span><span><CheckCircle2 size={16} aria-hidden="true"/> No real contacts or payments</span></div>
        </div>
      </section>
      <section className={styles.progressOverview} aria-label="Demonstration progress">
        <div className={styles.progressCopy}><span className={styles.eyebrow}>YOUR GUIDED JOURNEY</span><strong>{completedSteps} of {stages.length} steps completed</strong></div>
        <div className={styles.progressTrack} role="progressbar" aria-label="Completed walkthrough steps" aria-valuemin={0} aria-valuemax={stages.length} aria-valuenow={completedSteps}><span style={{width:`${completedSteps/stages.length*100}%`}}/></div>
        <small>Practice the process at your own pace. Nothing here changes a live record.</small>
      </section>
      <div className={styles.demoMenu}><WorkspaceMenu visualIcons contentId="stage-panel" title="Business demonstration" activeId={String(step)} items={[...stages.map((stage,i)=>({id:String(i),label:stage.name,visualIcon:workflowIcons[i],onSelect:()=>move(i)})),{id:"records",label:"Sample properties & contractors",href:"#demo-records"},{id:"assistant",label:"Operations Assistant preview",href:"#demo-assistant"}]} workspaces={[{id:"property",label:"Property Management",href:"/property-management",visualIcon:"properties"},{id:"business",label:"Business workspace",href:"/business/workspace"},{id:"home",label:"Home",href:"/"}]}/></div>
      <div className={styles.sectionHeading}><span className={styles.eyebrow}>THE EXAMPLE PORTFOLIO</span><h2>Explore the <span>sample records.</span></h2><p>Watch these details update as you complete each stage of the walkthrough.</p></div>
      <div className={styles.metrics}>
        <div><div className={styles.metricHead}><span className={styles.metricIcon}><Image src="/images/business/icons/team.webp" alt="" width={240} height={192} unoptimized /></span><small>Fictional business</small></div><strong>Riverview Property Co.</strong></div>
        <div><div className={styles.metricHead}><span className={styles.metricIcon}><Image src="/images/business/icons/properties.webp" alt="" width={240} height={192} unoptimized /></span><small>Portfolio</small></div><strong>3 sample sites</strong></div>
        <div><div className={styles.metricHead}><span className={styles.metricIcon}><Image src="/images/business/icons/maintenance.webp" alt="" width={240} height={192} unoptimized /></span><small>Unit 14 repair</small></div><strong>{!completed?'Draft':progress>=6?'Completed':stages[progress].name}</strong></div>
        <div><div className={styles.metricHead}><span className={styles.metricIcon}><Image src="/images/business/icons/quotations.webp" alt="" width={240} height={192} unoptimized /></span><small>Quotation</small></div><strong>{progress>=3?rand(quote):'Not recorded'}</strong></div>
      </div>
      <div className={styles.layout}><section id="stage-panel" className={styles.panel+' '+styles.stagePanel} aria-labelledby="stage-title">
        <div className={styles.stageHeader}><span className={styles.stageIcon}><Image src={`/images/business/icons/${workflowIcons[step]}.webp`} alt="" width={240} height={192} unoptimized /></span><div className={styles.stageTitleBlock}><span className={styles.eyebrow}>STEP {step+1} OF {stages.length} · MAINTENANCE WORKFLOW</span><h2 id="stage-title">{stages[step].name}</h2><span className={styles.stageStatus}>{step<=progress?'Completed':step===nextRequired?'Ready for action':'Explore this step'}</span></div></div><p className={styles.stageDescription}>{stages[step].body}</p>
        <div className={styles.stageProgress} role="progressbar" aria-label="Walkthrough progress" aria-valuemin={0} aria-valuemax={stages.length} aria-valuenow={completedSteps}><span style={{width:`${completedSteps/stages.length*100}%`}} /></div>
        <div className={styles.navigation}><button type="button" disabled={step===0} onClick={()=>move(step-1)}>← Previous</button><button type="button" disabled={step===stages.length-1} onClick={()=>move(step+1)}>Continue →</button><button type="button" onClick={restart}>Restart</button></div>
        {progress<step-1 ? <div className={styles.task}><strong>Earlier steps are needed first.</strong><p>Explore any step, then return to the next action to run the sample in order.</p><button className={styles.primary} onClick={()=>move(nextRequired)}>Go to Step {nextRequired+1} →</button></div>
          : progress>=step ? <div className={styles.task}><strong>Recorded in this sample</strong><p>{step===7?'Open the fictional site record below to review the history.':'The sample action for this step is complete.'}</p>{step<stages.length-1?<button className={styles.primary} onClick={()=>move(step+1)}>View next step →</button>:<button className={styles.primary} onClick={()=>{setSelectedSite('Riverview Court');setShowHistory(true);document.getElementById('demo-history')?.scrollIntoView({behavior:'smooth',block:'start'});}}>View maintenance history →</button>}</div>
          : <form className={styles.task} onSubmit={record}>
              {step===0&&<div className={styles.sampleBrief}><strong>Unit 14 · Leaking pipe</strong><span>Riverview Court · Plumbing · Assisted coordination</span><p>A resident reports a leaking pipe beneath the kitchen sink.</p></div>}
              {step===1&&<label>Priority<select value={priority} onChange={e=>setPriority(e.target.value)}><option>Urgent</option><option>Planned</option><option>Emergency</option></select></label>}
              {step===2&&<label>Preferred contractor<select value={contractor} onChange={e=>setContractor(e.target.value)}>{sampleContractors.map(c=><option key={c.name} value={c.name}>{c.name} · {c.trade}</option>)}</select></label>}
              {step===3&&<><label>Quoted amount (ZAR)<input type="number" min="1" step="0.01" value={quote} onChange={e=>setQuote(Number(e.target.value))} required /></label><p>No expenditure is approved by recording a quote.</p></>}
              {step===4&&<div className={styles.sampleBrief}><strong>Manager approval · {rand(quote)}</strong><span>{contractor} · fictional quotation</span><p>This is an explicit approval within the demo only.</p></div>}
              {step===5&&<label>Sample visit date<input type="date" value={visit} onChange={e=>setVisit(e.target.value)} required /></label>}
              {step===6&&<label>Completion note<textarea value={completion} minLength={8} onChange={e=>setCompletion(e.target.value)} required /></label>}
              {step===7&&<div className={styles.sampleBrief}><strong>Riverview Court · Unit 14</strong><span>{contractor} · {rand(quote)} approved · visit {visit}</span><p>{completion}</p></div>}
              <button type="submit" className={styles.primary}>{stages[step].action} →</button>
            </form>}
        {notice&&<p role="status" className={styles.notice}>{notice}</p>}
        <div className={styles.stepList} aria-label="Demo steps">{stages.map((stage,i)=><button type="button" key={stage.name} className={styles.stepRow} aria-current={i===step?'step':undefined} onClick={()=>move(i)}><span className={styles.stepIcon}><Image src={`/images/business/icons/${workflowIcons[i]}.webp`} alt="" width={240} height={192} unoptimized /></span><span className={styles.stepText}><strong>{String(i+1).padStart(2,'0')} · {stage.name}</strong><small>{i===step?'Currently viewing':i<=progress?'Action recorded':'Select to explore'}</small></span><span className={styles.stepTag}>{i===step?'Open':i<=progress?'✓':'→'}</span></button>)}</div>
      </section>
      <aside><section className={styles.panel}><div className={styles.panelIconHeading}><span className={styles.panelIcon}><Image src="/images/business/icons/maintenance.webp" alt="" width={240} height={192} unoptimized /></span><div><span className={styles.eyebrow}>SAMPLE JOB RECORD</span><h2>Riverview Court · Unit 14</h2></div></div><p>Plumbing · {priority} · Assisted coordination</p><dl className={styles.facts}><div><dt>Contractor</dt><dd>{progress>=2?contractor:'Not assigned'}</dd></div><div><dt>Estimate</dt><dd>Not recorded</dd></div><div><dt>Quotation</dt><dd>{progress>=3?rand(quote):'Awaiting quotation'}</dd></div><div><dt>Approved</dt><dd>{progress>=4?rand(quote):'Not approved'}</dd></div><div><dt>Scheduled</dt><dd>{progress>=5?visit:'Not scheduled'}</dd></div><div><dt>Payment</dt><dd>Not recorded</dd></div></dl></section>
      <section id="demo-assistant" className={styles.panel}><div className={styles.panelIconHeading}><span className={styles.panelIcon}><Image src="/images/business/icons/assistant.webp" alt="" width={240} height={192} unoptimized /></span><div><span className={styles.eyebrow}>HELP ALONG THE WAY</span><h2>Operations Assistant preview</h2></div></div><p>These scripted sample answers follow the fictional records above. The signed-in workspace has the live read-only assistant.</p><div className={styles.quickActions}><button onClick={()=>ask('attention')}>What needs attention?</button><button onClick={()=>ask('quote')}>What about the quote?</button><button onClick={()=>ask('contractor')}>Who is assigned?</button></div>{assistantAnswer&&<p role="status" className={styles.answer}>{assistantAnswer}</p>}</section></aside></div>
      <section id="demo-records" className={styles.panel+' '+styles.recordsPanel}><span className={styles.eyebrow}>BEHIND EACH MAINTENANCE JOB</span><h2>Property and <span className={styles.headingAccent}>contractor records.</span></h2><p>Open these fictional records to see how each part of the job connects.</p><div className={styles.recordGrid}><div><h3><span className={styles.recordHeaderIcon}><Image src="/images/business/icons/properties.webp" alt="" width={240} height={192} unoptimized /></span> Properties & Sites</h3>{sampleSites.map(site=><button className={styles.recordButton} key={site.name} onClick={()=>{setSelectedSite(site.name);setShowHistory(true);document.getElementById('demo-history')?.scrollIntoView({behavior:'smooth',block:'start'});}}><strong>{site.name}</strong><small>{site.detail}</small><span>View →</span></button>)}</div><div><h3><span className={styles.recordHeaderIcon}><Image src="/images/business/icons/contractors.webp" alt="" width={240} height={192} unoptimized /></span> Preferred contractors</h3>{sampleContractors.map(c=><button className={styles.recordButton} key={c.name} onClick={()=>{setSelectedContractor(c.name);document.getElementById('demo-contractor')?.scrollIntoView({behavior:'smooth',block:'start'});}}><strong>{c.name}</strong><small>{c.trade} · {c.availability}</small><span>Open →</span></button>)}</div></div>
      {selectedContractor&&<div id="demo-contractor" className={styles.history}><h3>{selectedContractor} · private sample record</h3><p>{sampleContractors.find(c=>c.name===selectedContractor)?.trade} · Fictional preferred contractor. {progress>=2?(contractor===selectedContractor?'Assigned to Unit 14 in this sample.':'Not assigned to the Unit 14 request. The recorded assignment has not changed.'):'No assignment has been recorded yet.'}</p>{progress<2&&<button className={styles.primary} onClick={()=>{setContractor(selectedContractor);move(2);document.getElementById('stage-panel')?.scrollIntoView({behavior:'smooth',block:'start'});}}>Choose for Unit 14 →</button>}</div>}
      <div id="demo-history" className={styles.history}><h3>{showHistory?`${selectedSite} · maintenance history`:'Sample activity'}</h3><p>{selectedSite!=='Riverview Court'?'This fictional site has no maintenance requests. Choose Riverview Court to inspect the Unit 14 example.':showHistory&&progress<7?'The Unit 14 job appears as completed history after all eight sample actions. Current steps are shown below.':'Every recorded action below is fictional and stays in this browser.'}</p>{selectedSite!=='Riverview Court'?<div className={styles.empty}>No sample maintenance recorded for {selectedSite}.</div>:progress<0?<div className={styles.empty}>Create the sample request to start the activity trail.</div>:<ol>{stages.slice(0,progress+1).map((stage,i)=><li key={stage.name}><strong>{stage.name}</strong><span>{i===3?`${contractor} quoted ${rand(quote)}`:i===4?`${rand(quote)} approved by a fictional manager`:i===5?`Visit recorded for ${visit}`:i===6?completion:stage.body}</span></li>)}</ol>}</div></section>
      <section className={styles.finalCta}><div><span className={styles.eyebrow}>READY TO MOVE FROM EXAMPLE TO REAL WORK?</span><h2>Build a better flow <span>for your business.</span></h2><p>Discuss how SCP could simplify maintenance requests, contractor coordination and approvals for your own portfolio.</p></div><Link className={styles.primary} href="/business#enquire">Discuss your business setup <ArrowRight size={18} aria-hidden="true"/></Link></section>
    </div>
  </main>;
}
