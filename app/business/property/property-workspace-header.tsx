import {Building2, ShieldCheck} from 'lucide-react';
import s from './property.module.css';

/** Shared between the authenticated Property Portal and the isolated, fictional design preview. */
type Props={
  displayName:string;
  role:string;
  logoUrl?:string|null;
  contactEmail?:string|null;
  contactPhone?:string|null;
};

export function PropertyWorkspaceHeader({displayName,role,logoUrl,contactEmail,contactPhone}:Props){
  return <section className={s.hero} aria-label="Your property management workspace">
    <div className={s.heroContent}>
      <div className={s.heroEyebrow}>
        <span className={s.heroEmblem} aria-hidden="true"><Building2 size={19} strokeWidth={1.7}/></span>
        <span className={s.kicker}>SCP Property Management</span>
      </div>
      {logoUrl&&<img className={s.logo} src={logoUrl} alt={displayName+' logo'}/>}
      <h1>{displayName}</h1>
      <p className={s.heroSubtitle}>Your personalised property management workspace</p>
      <div className={s.heroMeta}>
        <span className={s.roleBadge}><ShieldCheck size={15} aria-hidden="true"/>{role} access</span>
        <span className={s.heroPowered}>Powered by <strong>Skills Connect Pro</strong></span>
        {contactEmail&&<span className={s.heroContact}>{contactEmail}</span>}
        {contactPhone&&<span className={s.heroContact}>{contactPhone}</span>}
      </div>
    </div>
  </section>;
}
