import Link from 'next/link';
import type {BusinessContractor} from './types';
import styles from './workspace.module.css';

/** Open the user's own phone or email client. Never dispatch a message automatically. */
export function ContractorContact({contractor}:{contractor:BusinessContractor}){
 const phone=(contractor.contact_phone||'').replace(/[\s().-]/g,'');
 const email=(contractor.contact_email||'').trim();
 const validPhone=/^\+?\d{7,15}$/.test(phone);
 const validEmail=/^[^\s@?&#%]+@[^\s@?&#%]+\.[^\s@?&#%]+$/.test(email);
 return <section className={styles.panel}>
   <h2>Contact contractor</h2><p>{contractor.display_name}</p>
   <div className={styles.actions}>{validPhone&&<a href={'tel:'+phone} className={styles.button}>Call {contractor.contact_phone}</a>}{validEmail&&<a href={'mailto:'+email} className={styles.button}>Email contractor</a>}</div>
   {!validPhone&&!validEmail&&<p className={styles.fine}>Add a valid phone number or email in the contractor record.</p>}
   <Link href={`/business/workspace/contractors/${contractor.id}?org=${contractor.organisation_id}`}>Contractor details →</Link>
 </section>;
}
