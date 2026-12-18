import Image from 'next/image';
import Link from 'next/link';
import type {ReactNode} from 'react';
import styles from './workspace.module.css';
/** Read-only cards have no deceptive arrow. Linked records open their own workspace. */
export function BusinessRecordTile({label,description,icon='documents',status,href,actionLabel,children}:{label:string;description?:string;icon?:string;status?:string;href?:string;actionLabel?:string;children?:ReactNode}){
 const contents=<><span className={styles.recordIcon}><Image src={`/images/business/icons/${icon}.webp`} alt="" width={240} height={192} unoptimized/></span><span className={styles.recordCopy}><strong>{label}</strong>{description&&<small>{description}</small>}{status&&<span className={styles.recordStatus}>{status}</span>}</span></>;
 if(href&&children) return <article className={styles.recordTile}><Link href={href} className={styles.recordInsideLink}>{contents}{actionLabel&&<span className={styles.recordActionHint}>{actionLabel} ↗</span>}<span className={styles.recordArrow} aria-hidden="true">→</span></Link><div className={styles.recordActions}>{children}</div></article>;
 return href?<Link href={href} className={styles.recordTile+' '+styles.recordLink}>{contents}{actionLabel&&<span className={styles.recordActionHint}>{actionLabel} ↗</span>}<span className={styles.recordArrow} aria-hidden="true">→</span></Link>:<article className={styles.recordTile}>{contents}{children&&<div className={styles.recordActions}>{children}</div>}</article>;
}
