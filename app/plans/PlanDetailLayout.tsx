import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Clock3, ShieldCheck } from 'lucide-react';
import { ThemeModeToggle } from '@/components/ThemeModeToggle';
import styles from './plans-hero.module.css';

export function PlanDetailLayout({backHref,title,price,cadence,status,description,upcoming=false,features,children}:{
  backHref:string;title:string;price?:string;cadence?:string;status:string;description:string;upcoming?:boolean;features?:string[];children:ReactNode;
}){
  const StatusIcon=upcoming?Clock3:ShieldCheck;
  return <main className={styles.page}>
    <div className={styles.shell}>
      <header className={styles.detailNav}>
        <Link href={backHref}><ArrowLeft size={18} aria-hidden="true"/> Compare plans</Link>
        <ThemeModeToggle inline/>
      </header>
      <section className={styles.detailOffer}>
        <div className={styles.detailStatus}><StatusIcon size={17} aria-hidden="true"/> {status}</div>
        <h1>{title}</h1>
        {price&&<p className={styles.detailPrice}><strong>{price}</strong> {cadence}</p>}
        <p>{description}</p>
        {!!features?.length&&<><h2>What this plan is designed for</h2><ul className={styles.features}>
          {features.map(feature=><li key={feature}><Check size={16} aria-hidden="true"/><span>{feature}</span></li>)}
        </ul></>}
        {children}
      </section>
    </div>
  </main>;
}

export function PlanNotice({title,children}:{title:string;children:ReactNode}){
  return <aside className={styles.detailNotice}><ShieldCheck size={22} aria-hidden="true"/><div><h2>{title}</h2>{children}</div></aside>;
}
