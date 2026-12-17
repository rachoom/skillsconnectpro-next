import type {Metadata} from 'next';
import Image from 'next/image';
import Link from 'next/link';
import {ArrowLeft,ArrowRight,Building2,CheckCircle2,ChevronRight,LockKeyhole,Network,ShieldCheck,Sparkles} from 'lucide-react';
import s from './property-management.module.css';

export const metadata:Metadata={
  title:'Property Management App | Skills Connect Pro',
  description:'A private, personalised property management workspace for rental portfolios, tenancies, rent records, maintenance and contractors. Powered by Skills Connect Pro.',
  alternates:{canonical:'/property-management'},
};

const modules=[
  {image:'properties',label:'Portfolio & units',description:'Keep buildings, units and occupancy records connected.'},
  {image:'tenants',label:'Tenants & leases',description:'Manage tenancy details, lease dates and related records.'},
  {image:'rent',label:'Rent & operating costs',description:'Record rent, expenses and utilities in one workspace.'},
  {image:'maintenance',label:'Maintenance & contractors',description:'Track requests and work alongside your trusted contractors.'},
  {image:'reports',label:'Reports & oversight',description:'Review portfolio activity and export recorded financial data.'},
  {image:'assistant',label:'AI Property Manager',description:'Ask questions about records you are authorised to see.'},
] as const;

export default function PropertyManagementHome(){
  return <main className={s.page}>
    <a href="#property-main" className={s.skip}>Skip to Property Management</a>
    <header className={s.header}>
      <div className={s.headerInner}>
        <Link className={s.back} href="/"><ArrowLeft size={17} aria-hidden="true"/> SCP Home</Link>
        <Link href="/property-management" className={s.appBrand} aria-label="SCP Property Management home">
          <span className={s.brandMark}><Building2 size={21} aria-hidden="true"/></span>
          <span><small>SKILLS CONNECT PRO</small><strong>Property Management</strong></span>
        </Link>
        <Link href="/business/property" className={s.headerEnter}>Enter workspace <ArrowRight size={16} aria-hidden="true"/></Link>
      </div>
    </header>

    <div id="property-main" className={s.content}>
      <section className={s.hero} aria-labelledby="property-title">
        <div className={s.photo} aria-hidden="true">
          <Image src="/images/business/property-portfolio.webp" alt="" fill priority sizes="(max-width: 700px) 100vw, 55vw"/>
        </div>
        <div className={s.heroCopy}>
          <div className={s.eyebrow}><span className={s.appDot}/> YOUR PROPERTY OPERATIONS APP</div>
          <h1 id="property-title">A brighter way to manage <em>your properties.</em></h1>
          <p className={s.intro}>Properties, tenants, rental records and maintenance—organised in one personalised workspace, with your business in control.</p>
          <div className={s.actions}>
            <Link href="/business/property" className={s.primary}>Open Property Workspace <ArrowRight size={18} aria-hidden="true"/></Link>
            <Link href="/business#enquire" className={s.secondary}>Discuss a personalised setup</Link>
          </div>
          <div className={s.assurances}>
            <span><ShieldCheck size={16} aria-hidden="true"/> Private business records</span>
            <span><LockKeyhole size={16} aria-hidden="true"/> Account access required</span>
          </div>
        </div>
      </section>

      <section className={s.appBar} aria-label="Property Management app sections">
        <span className={s.appTag}><Building2 size={19} aria-hidden="true"/> SCP PROPERTY</span>
        <div className={s.appLinks}>
          <a href="#features">Explore features</a>
          <a href="#getting-started">How to begin</a>
          <Link href="/business/demo">Maintenance demo <ChevronRight size={15} aria-hidden="true"/></Link>
        </div>
      </section>

      <section className={s.modules} id="features" aria-labelledby="modules-title">
        <div className={s.sectionIntro}>
          <span className={s.eyebrow}>EVERYTHING IN ITS PLACE</span>
          <h2 id="modules-title">One focused app for your property portfolio.</h2>
          <p>Open a purpose-built workspace where each part of your property operation has its own clear place.</p>
        </div>
        <div className={s.moduleGrid}>
          {modules.map(m=><article className={s.module} key={m.label}>
            <span className={s.moduleIcon}><Image src={`/images/business/icons/${m.image}.webp`} width={240} height={192} alt="" unoptimized/></span>
            <h3>{m.label}</h3><p>{m.description}</p>
          </article>)}
        </div>
      </section>

      <section id="getting-started" className={s.ownership} aria-labelledby="ownership-heading">
        <div className={s.ownershipPhoto} aria-hidden="true">
          <Image src="/images/business/property-portfolio.webp" alt="" fill sizes="(max-width:900px) 100vw, 42vw"/>
        </div>
        <div className={s.ownershipCopy}>
          <span className={s.eyebrow}><Network size={16} aria-hidden="true"/> AN APP WITHIN SKILLS CONNECT PRO</span>
          <h2 id="ownership-heading">Your company's space. Our connected platform.</h2>
          <p>You don't need a separate website or another hosted application. Your organisation gets its own Property Management workspace inside Skills Connect Pro, while the rest of SCP stays a separate experience.</p>
          <div className={s.steps}>
            <div><CheckCircle2 size={18} aria-hidden="true"/><span><strong>Name your workspace</strong>Set up your own organisation and property portfolio.</span></div>
            <div><CheckCircle2 size={18} aria-hidden="true"/><span><strong>Bring your records together</strong>Add properties, units, tenants, leases and maintenance details.</span></div>
            <div><CheckCircle2 size={18} aria-hidden="true"/><span><strong>Keep your team in control</strong>Authorised members manage the records relevant to their roles.</span></div>
          </div>
          <div className={s.ownershipActions}>
            <Link href="/business/property?new=1" className={s.primary}>Create a workspace <ArrowRight size={17} aria-hidden="true"/></Link>
            <Link href="/business/demo" className={s.textLink}>Explore a sample maintenance workflow <ChevronRight size={16} aria-hidden="true"/></Link>
          </div>
          <p className={s.disclaimer}><Sparkles size={15} aria-hidden="true"/> The maintenance demo uses fictional data. Real property records are available only after signing in with the appropriate access.</p>
        </div>
      </section>
      <footer className={s.footer}>
        <Link href="/">Skills Connect Pro</Link>
        <span>Property Management · An SCP workspace</span>
        <Link href="/business">Business Suite <ArrowRight size={14} aria-hidden="true"/></Link>
      </footer>
    </div>
  </main>;
}
