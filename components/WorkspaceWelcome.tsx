import Image from 'next/image';
import styles from './WorkspaceWelcome.module.css';

export function WorkspaceWelcome({title='Good work starts here.',description='Bring your properties, people and projects together. One job at a time.'}:{title?:string;description?:string}) {
 return <aside className={styles.card} aria-label="Workspace welcome">
  <div className={styles.copy}><span className={styles.kicker}>Let’s get things moving</span><h2>{title}</h2><p>{description}</p><span className={styles.steps}>Plan <span aria-hidden="true">·</span> Coordinate <span aria-hidden="true">·</span> Complete</span></div>
  <Image className={styles.image} src="/plan-backgrounds/customer-project-scene.webp" alt="" width={1122} height={1402} sizes="(max-width:640px) 100px, 200px" loading="lazy"/>
 </aside>;
}
