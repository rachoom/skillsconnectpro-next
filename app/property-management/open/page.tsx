import type {Metadata} from 'next';
import Link from 'next/link';
import Image from 'next/image';
import {ArrowRight,Building2,LockKeyhole,ShieldCheck} from 'lucide-react';
import {AutoEnterWorkspace} from './auto-enter-workspace';
import styles from './share.module.css';

type Props={searchParams:Promise<{org?:string|string[]}>};
const ORG_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const image='/property-management/open/opengraph-image';
const domain='https://www.skillsconnectpro.co.za';

function workspaceFrom(query:string|string[]|undefined){
 const raw=typeof query==='string'?query:'';
 const org=ORG_ID.test(raw)?raw.toLowerCase():'';
 return {
  org,
  destination:org?`/business/property?org=${encodeURIComponent(org)}`:'/business/property',
  shareUrl:domain+'/property-management/open'+(org?'?org='+encodeURIComponent(org):''),
 };
}

// Public description is deliberately generic; this link never exposes tenants,
// addresses, rental amounts, contact details or membership information.
export async function generateMetadata({searchParams}:Props):Promise<Metadata>{
 const {shareUrl}=workspaceFrom((await searchParams).org);
 return {
  title:'Open Your Property Management Workspace | Skills Connect Pro',
  description:'Your personalised property operations system is ready. Sign in securely to manage properties, tenants, rent, maintenance and contractors.',
  robots:{index:false,follow:false},
  openGraph:{
   title:'SCP Property Management | Your private workspace',
   description:'A brighter way to manage properties, tenants and maintenance—all in one secure workspace.',
   url:shareUrl,
   siteName:'Skills Connect Pro',
   type:'website',
   locale:'en_ZA',
   images:[{url:image,width:1200,height:630,alt:'SCP Property Management — premium property operations workspace'}],
  },
  twitter:{
   card:'summary_large_image',
   title:'SCP Property Management | Your private workspace',
   description:'Manage your property portfolio in one private, personalised workspace.',
   images:[image],
  },
 };
}
export default async function OpenPropertyWorkspace({searchParams}:Props){
 const {destination}=workspaceFrom((await searchParams).org);
 return <main className={styles.page}>
  <AutoEnterWorkspace destination={destination}/>
  <section className={styles.card}>
   <div className={styles.photo} aria-hidden="true"><Image src="/images/business/property-portfolio.webp" alt="" fill priority sizes="(max-width:800px) 100vw, 850px"/></div>
   <div className={styles.content}>
    <div className={styles.brand}><span className={styles.icon}><Building2 size={27} aria-hidden="true"/></span><div><small>SKILLS CONNECT PRO</small><strong>Property Management</strong></div></div>
    <span className={styles.kicker}>YOUR PROPERTY OPERATIONS WORKSPACE</span>
    <h1>Your portfolio. <span>All in one place.</span></h1>
    <p>Open your personalised workspace to manage properties, tenants, rental records, contractors and maintenance.</p>
    <Link className={styles.cta} href={destination}>Enter your workspace <ArrowRight size={21} aria-hidden="true"/></Link>
    <p className={styles.note}><ShieldCheck size={17} aria-hidden="true"/> Only authorised company members can view the private records.</p>
    <p className={styles.note}><LockKeyhole size={17} aria-hidden="true"/> Sign in with your own verified SCP account.</p>
   </div>
  </section>
 </main>;
}
