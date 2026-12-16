import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Building2, ShieldCheck } from 'lucide-react';
import { BusinessEnquiryForm } from './business-enquiry-form';
import styles from './business.module.css';

export const metadata: Metadata = {
  title: 'For Business | Skills Connect Pro',
  description: 'Bring your properties, contractors and maintenance operations into one intelligent workspace.',
};

export default function BusinessLanding() {
  return <main className={styles.page}>
    <nav className={styles.top} aria-label="Business navigation">
      <Link href="/" className={styles.brand}><span className={styles.brandMark}>S</span> Skills Connect Pro <span>Business</span></Link>
      <div><Link href="/business/demo">Explore demo</Link><Link href="/business/workspace">Open workspace</Link></div>
    </nav>
    <section className={styles.hero}>
      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}>Maintenance operations for organisations</p>
        <h1>Your properties. Your contractors. Your maintenance. <em>One intelligent platform.</em></h1>
        <p>Spend less time chasing updates and more time making informed decisions. Keep requests, quotations, approvals and work progress in one place while your team stays in control.</p>
        <div className={styles.actions}>
          <a href="#enquire" className={styles.primary}>Book a Business Demo <ArrowRight size={18} /></a>
          <Link href="/business/demo" className={styles.secondary}>Explore the Business Platform</Link>
        </div>
        <div className={styles.heroFoot}><ShieldCheck size={17} /> Keep your current contractors · Add local professionals when needed</div>
      </div>
      <div className={styles.preview} aria-label="Illustrative operations overview">
        <div className={styles.previewHead}><span>Commercial command centre</span><span>Illustrative view</span></div>
        <div className={styles.previewHero}><Building2 size={25} /><div><strong>One view of every property</strong><small>Requests, people and approvals together</small></div></div>
        <div className={styles.previewRows}><div><span className={styles.dot} /> Request received <b>Assess</b></div><div><span className={styles.dot} /> Contractor identified <b>Coordinate</b></div><div><span className={styles.dot} /> Quote ready <b>Approve</b></div></div>
        <div className={styles.previewBottom}>Your team decides. Every decision stays recorded.</div>
      </div>
    </section>
    <section className={styles.section}>
      <p className={styles.eyebrow}>Built for teams managing real places</p>
      <h2>Make the work visible. Make the next step clear.</h2>
      <div className={styles.features}>
        <article><Image src="/images/business/icons/maintenance.webp" width={240} height={192} alt="" className={styles.featureArtwork} unoptimized /><h3>One maintenance register</h3><p>See requests across properties and sites, with a clear history from first report to completion.</p></article>
        <article><Image src="/images/business/icons/contractors.webp" width={240} height={192} alt="" className={styles.featureArtwork} unoptimized /><h3>Your contractor network</h3><p>Keep trusted contractors close. Record private contacts and bring in local providers when you need more capacity.</p></article>
        <article><Image src="/images/business/icons/quotations.webp" width={240} height={192} alt="" className={styles.featureArtwork} unoptimized /><h3>Controlled approvals</h3><p>Record quotes separately from estimates. Give an authorised manager a clear decision point before spend is approved.</p></article>
        <article><Image src="/images/business/icons/partners.webp" width={240} height={192} alt="" className={styles.featureArtwork} unoptimized /><h3>Human help when it counts</h3><p>Choose self-managed, assisted or managed coordination. During the pilot, our team handles assisted work with you.</p></article>
      </div>
    </section>
    <section className={styles.partner} id="enquire">
      <div><p className={styles.eyebrow}>Founding Business Partner Programme</p><h2>Help shape a better way to run maintenance.</h2><p>We are working with our first three to five business partners to learn their workflows, remove repetitive administration and build around real operating needs.</p><p>Property managers and managing agents are our first focus. Other organisations with recurring maintenance needs are welcome to enquire.</p></div>
      <BusinessEnquiryForm />
    </section>
    <footer className={styles.footer}><Link href="/">Skills Connect Pro</Link><span>Local people. Real skills. Brighter opportunities.</span><Link href="/privacy-policy">Privacy</Link></footer>
  </main>;
}
