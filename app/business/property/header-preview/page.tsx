import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import {WorkspaceWelcome} from '@/components/WorkspaceWelcome';
import {PropertyWorkspaceHeader} from '../property-workspace-header';
import s from '../property.module.css';

/** Public-facing design review for PREVIEW deployments only.
 * Uses the very same header component and styling as the authenticated portal.
 * No Supabase reads, sessions, API calls, financial information or real tenant data.
 */
export const dynamic='force-dynamic';
export const metadata:Metadata={
  title:'Property Management Header | Design Preview',
  robots:{index:false,follow:false},
};

export default function PropertyHeaderPreview(){
  if(process.env.VERCEL_ENV!=='preview'&&process.env.NODE_ENV!=='development')notFound();

  return <main className={s.page} data-workspace-shell data-workspace-content>
    <header className={s.header}>
      <Link href="/business">← SCP Business</Link>
      <Link href="/business/demo">Interactive demo</Link>
      <Link href="/">Home</Link>
    </header>
    <div className={s.shell}>
      <p role="status" style={{margin:'0 0 18px',padding:'10px 14px',border:'1px solid #9a7b3680',borderRadius:12,fontSize:13,lineHeight:1.5,color:'#f7da7f',background:'#1d1b15'}}>
        DESIGN PREVIEW · Sample branding only · No sign-in required · No customer records
      </p>
      <PropertyWorkspaceHeader displayName="Musi Properties" role="owner"/>
      <WorkspaceMenu
        visualIcons
        title="Property Management"
        activeId="overview"
        items={[{id:'overview',label:'Portfolio',href:'/business/property/header-preview'}]}
        workspaces={[{id:'business',label:'SCP Business',href:'/business'},{id:'assistant',label:'Interactive Business Demo',href:'/business/demo'}]}
      />
      <WorkspaceWelcome
        image="properties"
        title="A brighter day for your portfolio."
        description="Keep the details together, from the next repair to the next rental."
      />
    </div>
  </main>;
}
