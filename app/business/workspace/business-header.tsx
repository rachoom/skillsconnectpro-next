'use client';
import Link from 'next/link';
import Image from 'next/image';
import styles from './workspace.module.css';
export function BusinessWorkspaceHeader({org,propertyAccess=false,backHref='/business',showFunctions=true}:{org?:string;propertyAccess?:boolean;backHref?:string;showFunctions?:boolean}){
 return <header className={styles.header}><div className={styles.headerInner}>
  <Link className={styles.brand} href={backHref}><span className={styles.businessMark}><Image src="/images/business/icons/workspace.webp" alt="" width={64} height={52} unoptimized/></span> SCP Business</Link>
  <div className={styles.headerLinks}>{propertyAccess&&org&&<Link href={`/business/property?org=${encodeURIComponent(org)}`}>SCP Property</Link>}<Link href="/">Home</Link><Link href="/my-projects">My Projects</Link></div>
  {showFunctions&&<button type="button" className={styles.headerFunctions} aria-haspopup="dialog" onClick={()=>document.getElementById('business-functions-menu')?.click()}>Functions</button>}
 </div></header>;
}
