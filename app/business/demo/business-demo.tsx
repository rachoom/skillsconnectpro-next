'use client';

import { useState } from 'react';
import Link from 'next/link';
import styles from '../workspace/workspace.module.css';

const stages=[
  {name:'Request received',body:'A manager reports a leaking pipe at Unit 14, Riverview Court.'},
  {name:'Assessment',body:'The guided assistant flags an urgent plumbing issue and recommends an inspection. This is a fictional example.'},
  {name:'Contractor identified',body:'A preferred plumbing contractor is selected from the fictional company network.'},
  {name:'Quotation received',body:'A R2,450 quotation is recorded for the repair.'},
  {name:'Approval',body:'An authorised operations manager approves R2,450.'},
  {name:'Scheduled',body:'The job is scheduled for the next available visit.'},
  {name:'Completion',body:'The contractor submits completion photos and the coordinator confirms the work.'},
  {name:'Maintenance history',body:'The completed request is retained on Riverview Court’s property record.'},
];
export function BusinessDemo(){
  const [step,setStep]=useState(0);
  const [question,setQuestion]=useState(false);
  return <main className={styles.page}><header className={styles.header}><div className={styles.headerInner}><Link className={styles.brand} href="/business"><span className={styles.mark}>S</span> SCP Business</Link><div className={styles.headerLinks}><Link href="/business#enquire">Book a demo</Link><Link href="/business/workspace">Workspace</Link></div></div></header><div className={styles.shell}>
    <div className={styles.intro}><div><span className={styles.eyebrow}>Interactive demonstration · fictional data</span><h1>See the whole job come together.</h1><p>Explore a sample property management workflow. This demonstration never contacts contractors or changes live records.</p></div></div>
    <div className={styles.grid}><div className={styles.metric}><span>Fictional company</span><strong style={{fontSize:'1.2rem'}}>Riverview Property Co.</strong></div><div className={styles.metric}><span>Example sites</span><strong>3</strong></div><div className={styles.metric}><span>Example request</span><strong style={{fontSize:'1.2rem'}}>Unit 14 · Leak</strong></div><div className={styles.metric}><span>Quoted amount</span><strong>R2,450</strong></div></div>
    <div className={styles.split}><section className={styles.panel}><span className={styles.eyebrow}>Step {step+1} of {stages.length}</span><h2 style={{fontSize:'1.7rem',marginTop:12}}>{stages[step].name}</h2><p>{stages[step].body}</p><div className={styles.actions}><button disabled={step===0} onClick={()=>setStep(step-1)}>← Previous</button><button disabled={step===stages.length-1} onClick={()=>setStep(step+1)}>Continue →</button><button onClick={()=>setStep(0)}>Restart</button></div><div className={styles.list} style={{marginTop:22}}>{stages.map((s,i)=><button key={s.name} className={styles.row} style={{textAlign:'left',cursor:'pointer',color:'inherit'}} onClick={()=>setStep(i)}><strong>{i+1}. {s.name}</strong><span className={styles.badge}>{i===step?'Viewing':i<step?'Earlier':'Explore'}</span></button>)}</div></section>
      <aside><section className={styles.panel}><span className={styles.eyebrow}>Sample request</span><h2 style={{marginTop:12}}>Riverview Court · Unit 14</h2><p>Plumbing · Urgent · Assisted coordination</p><p className={styles.fine}>The sample operations team retains its own contractor. The SCP team would assist with follow-ups during a real pilot.</p><p>Estimate: not recorded</p><p>Quotation: {step>=3?'R2,450':'Awaiting quotation'}</p><p>Approved: {step>=4?'R2,450':'Not approved'}</p><p>Payment: not recorded</p></section><section className={styles.panel}><h2>Operations Assistant example</h2><button className={styles.button} onClick={()=>setQuestion(!question)}>Ask: What needs attention?</button>{question&&<p role="status">In this fictional example, Unit 14’s urgent leak needs an assessment{step>=3?' and a quotation decision':''}. No real system action has been taken.</p>}<p className={styles.fine}>The live business pilot uses recorded company data and requires explicit approval for financial actions.</p></section></aside>
    </div><div className={styles.panel}><h2>Ready to discuss your workflow?</h2><p>Explore a demo with your own maintenance scenarios and contractor arrangements.</p><Link href="/business#enquire" className={styles.button}>Book a Business Demo</Link></div>
  </div></main>;
}
