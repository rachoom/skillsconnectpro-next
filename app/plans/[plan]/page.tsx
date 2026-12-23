import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, Clock3, ShieldCheck } from 'lucide-react';
import {getUpcomingPlan} from '@/services/publicPlanOffers.mjs';
import {ThemeModeToggle} from '@/components/ThemeModeToggle';
import styles from '../plans-hero.module.css';

type Props={params:Promise<{plan:string}>};
export async function generateMetadata({params}:Props){
  const offer=getUpcomingPlan((await params).plan);
  return {title:offer?offer.name+' | Skills Connect Pro':'Plans | Skills Connect Pro'};
}
export default async function PlanDetails({params}:Props){
  const offer=getUpcomingPlan((await params).plan);
  if(!offer)notFound();
  return <main className={styles.page}>
    <div className={styles.shell}>
      <header className={styles.detailNav}>
        <Link href={'/plans?audience='+offer.audience}><ArrowLeft size={18} aria-hidden="true"/> Compare plans</Link>
        <ThemeModeToggle inline/>
      </header>
      <section className={styles.detailOffer}>
        <div className={styles.detailStatus}><Clock3 size={17} aria-hidden="true"/> Online subscription coming soon</div>
        <h1>{offer.name}</h1>
        <p className={styles.detailPrice}><strong>R{offer.price}</strong> per month</p>
        <p>{offer.summary}</p>
        <h2>What this plan is designed for</h2>
        <ul className={styles.features}>
          {offer.highlights.map(feature=><li key={feature}><Check size={16} aria-hidden="true"/><span>{feature}</span></li>)}
        </ul>
        <aside className={styles.detailNotice}>
          <ShieldCheck size={22} aria-hidden="true"/>
          <div><h2>Payment availability</h2>
            <p>Recurring payment and account activation checks are still in progress. You can explore the existing workspace now without subscribing. Final plan benefits and limits will be shown before purchase.</p>
          </div>
        </aside>
        <Link className={styles.detailAction} href={offer.workspace}>{offer.workspaceLabel}<ArrowRight size={18} aria-hidden="true"/></Link>
      </section>
    </div>
  </main>;
}
