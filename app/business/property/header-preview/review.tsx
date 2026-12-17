'use client';
import {useState,type FormEvent} from 'react';
import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import {WorkspaceWelcome} from '@/components/WorkspaceWelcome';
import {PropertyWorkspaceHeader} from '../property-workspace-header';
import s from '../property.module.css';
import r from './review.module.css';

const items=[
 ['overview','Portfolio'],['sites','Properties'],['units','Units'],['tenants','Tenants'],['leases','Leases & occupancy'],['rent','Rental ledger'],['utilities','Utilities'],['expenses','Expenses'],['maintenance','Maintenance'],['documents','Documents'],['reports','Reports'],['assistant','AI Property Manager'],['settings','Settings']
] as const;
const samples:Record<string,string[][]>={
 sites:[['Sunrise Court','Residential · 4 units'],['Oakfield Gardens','Residential · 2 units']],
 units:[['Sunrise Court · Unit 1','Occupied · Example unit'],['Sunrise Court · Unit 2','Vacant · Example unit'],['Oakfield Gardens · Unit 5','Occupied · Example unit']],
 tenants:[['Sample tenant A','Sunrise Court · Unit 1'],['Sample tenant B','Oakfield Gardens · Unit 5']],
 leases:[['Unit 1 · Lease agreement','Active · Sample lease'],['Unit 5 · Lease agreement','Active · Sample lease']],
 rent:[['December rent · Unit 1','R6,200 · Sample entry'],['December payment · Unit 1','R6,200 · Sample entry']],
 utilities:[['Water meter reading','Sunrise Court · Sample'],['Electricity meter reading','Oakfield Gardens · Sample']],
 expenses:[['Garden service','R850 · Sample expense']],
 maintenance:[['Kitchen tap leaking','Unit 1 · Assessment required'],['Gate motor service','Oakfield Gardens · Scheduled']],
 documents:[['Sample lease agreement','Fictional document · No download'],['Example maintenance record','Fictional document']],
 reports:[['Portfolio overview','Sample occupancy and maintenance report']]
};
type Mode='property'|'setup'|'tenant';
export function PropertyExperienceReview(){
 const [name,setName]=useState('Sunrise Properties'),[draft,setDraft]=useState(''),[fresh,setFresh]=useState(false),[mode,setMode]=useState<Mode>('property'),[tab,setTab]=useState('overview'),[entry,setEntry]=useState(0),[autoOpen,setAutoOpen]=useState(false);
 function openProperty(auto=false){setMode('property');setTab('overview');setAutoOpen(auto);setEntry(x=>x+1);}
 function startSetup(){setDraft('');setMode('setup');}
 function create(e:FormEvent<HTMLFormElement>){e.preventDefault();const n=draft.trim();if(n.length<2)return;setName(n);setFresh(true);openProperty(true);}
 function reset(){setName('Sunrise Properties');setFresh(false);openProperty();}
 const actions=[{id:'tenant-preview',label:'Tenant portal preview',visualIcon:'tenants',onSelect:()=>setMode('tenant')},{id:'new-workspace',label:'Create a new property workspace',visualIcon:'workspace',onSelect:startSetup}];
 const figures=[['Properties',fresh?'0':'2','sites'],['Rental units',fresh?'0':'6','units'],['Occupied units',fresh?'0':'4','units'],['Vacant units',fresh?'0':'2','units'],['Open maintenance',fresh?'0':'2','maintenance'],['Occupancy rate',fresh?'—':'67%','leases']];
 const current=items.find(([id])=>id===tab)?.[1]||'Portfolio';
 return <main className={s.page} data-workspace-shell data-workspace-content tabIndex={-1}>
  <header className={s.header}><button className={r.navButton} onClick={()=>openProperty(true)}>Property Management</button><button className={r.navButton} onClick={()=>setMode('tenant')}>Tenant portal preview</button><button className={r.navButton} onClick={startSetup}>New workspace</button></header>
  <div className={s.shell}>
  <div className={r.reviewNotice} role="status"><div><strong>Interactive design preview</strong><span>Fictional data only · No login · Changes stay in this preview</span></div><button type="button" onClick={reset}>Reset sample</button></div>
  {mode==='setup'?<>
    <div className={r.setupHero}><div><span className={s.kicker}>SCP Property Management</span><h1>Make it yours.</h1><p>Start with your own business name. Your private workspace begins empty, ready for your properties, tenants and team.</p></div></div>
    <form className={s.form+' '+r.setupForm} onSubmit={create}><h2>Set up your property business</h2><label>Business or portfolio name<input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="e.g. Sunrise Property Management" minLength={2} maxLength={140} required autoComplete="off"/></label><p className={s.fine}>Try a name of your choice. This demo creates no real account or database records.</p><button className={s.primary}>Create my property workspace</button><button type="button" className={r.cancel} onClick={()=>openProperty()}>Return to portfolio</button></form>
  </>:mode==='tenant'?<>
    <div className={r.tenantNote}><strong>Manager preview · sample tenancy</strong><p>See the tenant experience without signing in as a tenant. This preview uses fictional records; forms, uploads and payments are disabled.</p><button className={r.cancel} onClick={()=>openProperty()}>Return to Property Management</button></div>
    <PropertyWorkspaceHeader displayName={name} role="Tenant preview"/>
    <section className={s.panel}><h2>My tenancy</h2><strong>Sample apartment · Unit 12</strong><p>Occupancy ongoing · Rent due on day 1</p><p>Recorded balance: R0.00 · Sample balance</p><p className={s.fine}>Statements & payment history (preview only)</p></section>
    <section className={s.panel}><h2>Notices from your manager</h2><p>Example: scheduled building maintenance next week.</p></section>
    <section className={s.panel}><h2>Maintenance</h2><div className={s.row}><strong>Kitchen tap leaking · sample</strong><span>Submitted</span></div><form className={s.form} onSubmit={e=>e.preventDefault()}><h2>Report a problem</h2><label>Tenancy<select disabled><option>Sample apartment · Unit 12</option></select></label><label>Short title<input disabled placeholder="Describe the problem"/></label><label>Description<textarea disabled placeholder="Describe the repair"/></label><label>Priority<select disabled><option>Planned</option></select></label><button className={s.primary} disabled>Submit maintenance request</button></form></section>
  </>:<>
    <PropertyWorkspaceHeader displayName={name} role="owner"/>
    <WorkspaceMenu key={entry} autoOpenMobile={autoOpen} visualIcons title="Property Management" activeId={tab} items={items.map(([id,label])=>({id,label,onSelect:()=>setTab(id)}))} workspaces={actions}/>
    {tab==='overview'?<>
      <WorkspaceWelcome image="properties" goldAccent title="A brighter day for your portfolio." description="Keep the details together, from the next repair to the next rental."/>
      <section className={s.panel}><h2>Complete your workspace setup</h2><div className={s.actions}>{[['Register properties','sites'],['Add rental units','units'],['Create tenancies','leases'],['Record rent','rent'],['Personalise workspace','settings']].map(([label,id])=><button type="button" key={id} onClick={()=>setTab(id)}>{!fresh&&['sites','units','leases'].includes(id)?'✓':'○'} {label}</button>)}</div></section>
      <div className={s.metrics}>{figures.map(([label,value,id])=><button type="button" className={s.metric} key={label} onClick={()=>setTab(id)}><span>{label} ↗</span><strong>{value}</strong></button>)}</div>
    </>:tab==='settings'?<>
      <form className={s.form+' '+r.setupForm} onSubmit={e=>{e.preventDefault();const value=String(new FormData(e.currentTarget).get('name')||'').trim();if(value.length>=2){setName(value);openProperty();}}}><h2>Personalise workspace</h2><label>Business display name<input key={name} name="name" defaultValue={name} minLength={2} maxLength={140} required/></label><button className={s.primary}>Save preview name</button></form><section className={s.panel}><h2>Your private workspace</h2><p>Preview a fresh property company without overwriting your existing workspace.</p><div className={s.actions}><button onClick={startSetup}>Create separate workspace</button><button onClick={()=>setMode('tenant')}>Tenant portal preview</button></div></section>
    </>:tab==='assistant'?<section className={s.panel}><h2>Intelligent AI Property Manager</h2><p>Review occupancy, rent, repairs and business records with your assistant. Live AI is not connected to this no-login demonstration.</p><div className={s.actions}><button onClick={()=>setTab('maintenance')}>View maintenance</button><button onClick={()=>setTab('reports')}>View reports</button></div></section>:<section className={s.panel}><h2>{current}</h2>{fresh||!samples[tab]?.length?<p>No records yet. This is an empty sample workspace.</p>:samples[tab].map(([title,detail])=><div key={title} className={s.row}><div><strong>{title}</strong><small>{detail}</small></div><span className={s.fine}>Example</span></div>)}<div className={s.actions}><button onClick={()=>setTab('overview')}>Return to portfolio</button>{tab==='tenants'&&<button onClick={()=>setMode('tenant')}>Preview tenant portal</button>}</div></section>}
  </>}
  </div>
 </main>;
}
