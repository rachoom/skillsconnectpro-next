import Image from 'next/image';
import {businessVisuals,type BusinessVisualKind} from '@/services/businessVisuals';
import styles from './WorkspaceWelcome.module.css';

type Props={title?:string;description?:string;image?:BusinessVisualKind;compact?:boolean;goldAccent?:boolean};
export function WorkspaceWelcome({title='Make every workday count.',description='Stay on top of your properties, maintenance and contractor activity.',image='operations',compact=false,goldAccent=false}:Props) {
 const asset=businessVisuals[image];
 return <aside className={`${styles.card} ${compact?styles.compact:''} ${goldAccent?styles.goldAccent:''}`} aria-label="Workspace welcome">
  <div className={styles.copy}><span className={styles.kicker}>Your operations, simplified</span><h2>{goldAccent && title==='A brighter day for your portfolio.' ? <>A brighter day <span className={styles.headingAccent}>for your portfolio.</span></> : title}</h2><p>{description}</p><span className={styles.steps}>Plan <span aria-hidden="true">·</span> Coordinate <span aria-hidden="true">·</span> Complete</span></div>
  <div className={styles.media}><Image src={asset.src} alt="" fill sizes={compact?'(max-width:600px) 112px, 32vw':'(max-width:600px) 100vw, 42vw'} loading="lazy" style={{objectPosition:asset.position}}/></div>
 </aside>;
}
