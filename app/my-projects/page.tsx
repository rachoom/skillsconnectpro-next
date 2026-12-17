import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, BriefcaseBusiness, CalendarDays, FolderKanban, LayoutDashboard, LogOut, MapPin, PackageOpen, PackageSearch, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import { customerProjectStatusLabel } from '@/services/marketplace/customerProjectPresentation';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import styles from './workspace.module.css';
import { hardwareQuotesEnabled } from '@/services/hardwareFeature';
import { WorkspaceThemeToggle } from './workspace-theme-toggle';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'My Projects | Skills Connect Pro',
  description: 'Reopen and manage your Skills Connect Pro project briefs, materials, estimates and documents.',
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function money(min: number | null, max: number | null) {
  if (min === null && max === null) return 'Estimate pending';
  const format = (value: number) => new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR', maximumFractionDigits: 0 }).format(value);
  if (min !== null && max !== null) return `${format(min)} – ${format(max)}`;
  return format((min ?? max) as number);
}

/** Decorative photography matched to a saved job's trade. Unknown trades use general maintenance. */
function projectVisual(category:string|null):string {
  const trade=(category??'').toLowerCase();
  if(/electric|wiring|solar|lighting|power/.test(trade))return 'electrical';
  if(/plumb|water|geyser|drain|pipe|leak/.test(trade))return 'plumbing';
  if(/renovat|build|construct|paint|roof|til|floor|carpent|kitchen|bathroom/.test(trade))return 'renovation';
  return 'maintenance';
}

export default async function MyProjectsPage({ searchParams }: Props) {
  const params = await searchParams;
  const showHardwareQuotes = hardwareQuotesEnabled();
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect('/sign-in?next=/my-projects');

  const [{ data: projects, error }, { data: roles }, { data: subscriptions }] = await Promise.all([
    supabase.from('projects').select('id,title,customer_description,category,status,location_text,estimated_min,estimated_max,estimate_currency,created_at,updated_at').order('updated_at', { ascending: false }),
    supabase.from('account_roles').select('role,status,is_primary,linked_artisan_id').eq('user_id', user.id),
    supabase.from('account_subscriptions').select('plan_code,ends_at,starts_at').eq('user_id', user.id).eq('status', 'active').order('starts_at', { ascending: false }).limit(1),
  ]);

  const activeProjects = (projects ?? []).filter((project) => !['completed', 'cancelled'].includes(project.status)).length;
  const linkedArtisanRole = (roles ?? []).find(
    (role) => role.role === 'artisan' && role.status === 'active' && role.linked_artisan_id,
  );
  const roleLabels = (roles ?? [])
    .filter((role) => role.status === 'active' && (role.role !== 'artisan' || role.linked_artisan_id))
    .map((role) => role.role.replaceAll('_', ' '));
  const activePlan = (subscriptions ?? []).find((subscription) => !subscription.ends_at || new Date(subscription.ends_at).getTime() > Date.now()) ?? null;
  const activePlanLabel = activePlan?.plan_code === 'project_pass_90' ? 'Home Project Pass' : activePlan?.plan_code === 'basic_30' ? 'Basic' : 'Free';
  const claimState = Array.isArray(params.claim) ? params.claim[0] : params.claim;
  const dashboardState = Array.isArray(params.dashboard) ? params.dashboard[0] : params.dashboard;

  return (
    <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}>
      <AccountNav hasArtisanAccess={Boolean(linkedArtisanRole)} />
      <div className={styles.shell}>
        <WorkspaceMenu visualIcons title="My Projects" items={[{id:'projects',label:'Saved projects',href:'#saved-projects-heading',visualIcon:'workspace'},{id:'assistant',label:'Intelligent AI Assistant',href:'/assistant',visualIcon:'assistant'},{id:'estimate',label:'Estimate my project',href:'/estimator',visualIcon:'quotations'},{id:'materials',label:'Materials & Procurement',href:'/materials',visualIcon:'expenses'},...(showHardwareQuotes?[{id:'hardware',label:'Hardware quotations',href:'/hardware-quotations',visualIcon:'quotations'}]:[]),{id:'plans',label:'Customer plans',href:'/plans#homeowners',visualIcon:'performance'}]} workspaces={[...(linkedArtisanRole?[{id:'provider',label:'Artisan Business',href:'/artisan-business',visualIcon:'contractors'}]:[]),{id:'business',label:'SCP Business',href:'/business/workspace'},{id:'property',label:'Property Management',href:'/business/property'},{id:'home',label:'Home',href:'/'}]}/>

        {claimState === 'saved' && <div className={styles.notice}>Project saved. You can now reopen it from any device.</div>}
        {claimState === 'failed' && <div className={styles.error}>We could not attach that guest project. Its original secure project link still works.</div>}
        {dashboardState === 'not-authorised' && <div className={styles.error} role="alert">This dashboard could not be opened with your current account. Please check that you are signed in to the account that owns the project, or use your original secure project link.</div>}
        {dashboardState === 'unavailable' && <div className={styles.error} role="alert">We could not open your project dashboard right now. Your saved project has not been changed. Please try Open Project Dashboard again, or use Manage Project.</div>}
        {error && <div className={styles.error}>Your workspace could not be loaded: {error.message}</div>}

        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>Private project workspace</span>
            <h1>My Projects</h1>
            <p>Manage your project briefs, estimates, materials and documents in one place.</p>
            <Link href="/assistant" className={styles.primaryLink}><Sparkles size={17} /> Start with the AI Assistant</Link>
          </div>
          <div className={styles.heroArtwork} aria-hidden="true">
            <Image src="/images/my-projects/hero-workbench.webp" alt="" fill priority unoptimized sizes="(max-width:900px) 100vw, 42vw" />
          </div>
        </section>

        <section className={styles.stats} aria-label="Account summary">
          <div className={styles.stat}><span className={styles.statIcon}><Image src="/images/my-projects/total-projects.webp" width={173} height={163} alt="" unoptimized /></span><span>Total projects</span><strong>{projects?.length ?? 0}</strong></div>
          <div className={styles.stat}><span className={styles.statIcon}><Image src="/images/my-projects/active-projects.webp" width={162} height={163} alt="" unoptimized /></span><span>Active projects</span><strong>{activeProjects}</strong></div>
          <div className={styles.stat}><span className={styles.statIcon}><Image src="/images/my-projects/current-plan.webp" width={162} height={146} alt="" unoptimized /></span><span>Current plan</span><strong style={{ fontSize: '1.05rem' }}>{activePlanLabel}</strong>{activePlan?.ends_at && <small>Until {new Date(activePlan.ends_at).toLocaleDateString('en-ZA', { dateStyle: 'medium' })}</small>}</div>
          <div className={styles.stat}><span className={styles.statIcon}><Image src="/images/my-projects/account-access.webp" width={166} height={163} alt="" unoptimized /></span><span>Account access</span><strong style={{ fontSize: '1.05rem', textTransform: 'capitalize' }}>{roleLabels.join(' · ') || 'Customer'}</strong></div>
        </section>

        <h2 id="saved-projects-heading" style={{ margin: '28px 0 16px' }}>Your projects</h2>
        <section className={styles.grid} aria-labelledby="saved-projects-heading">
          {(projects ?? []).map((project) => (
            <article className={styles.projectCard} key={project.id}>
              <div className={styles.cardTop}>
                <span className={styles.category}>{project.category}</span>
                <span className={styles.status}>{customerProjectStatusLabel(project.status)}</span>
              </div>
              <div className={styles.projectVisual} aria-hidden="true">
                <Image src={`/images/my-projects/${projectVisual(project.category)}.webp`} alt="" fill unoptimized sizes="(max-width:900px) 100vw, 48vw" />
              </div>
              <h2>{project.title}</h2>
              <p className={styles.description}>{project.customer_description}</p>
              <div className={styles.meta}>
                <span><MapPin size={15} /> {project.location_text}</span>
                <span><CalendarDays size={15} /> {new Date(project.updated_at).toLocaleDateString('en-ZA', { dateStyle: 'medium' })}</span>
              </div>
              <div className={styles.open}><span>{money(project.estimated_min, project.estimated_max)}</span></div>
              <div className={styles.projectActions}>
                <Link href={`/my-projects/${project.id}/dashboard`} prefetch={false} className={styles.dashboardAction} aria-label={`Open project dashboard: ${project.title}`}>
                  <LayoutDashboard size={17} aria-hidden="true" /> Open Project Dashboard
                </Link>
                <Link href={`/my-projects/${project.id}`} className={styles.secondaryProjectAction}>
                  Manage Project <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
          {!projects?.length && (
            <div className={styles.empty}>
              <div className={styles.emptyIcon}><FolderKanban size={30} /></div>
              <h2>Your first workspace is ready when you are.</h2>
              <p>Use the AI Project Assistant to clarify a job, build a preliminary estimate and save it as a project.</p>
              <Link href="/assistant" className={styles.primaryLink} style={{ display: 'inline-flex' }}><Plus size={17} /> Plan a project</Link>
            </div>
          )}
        </section>

        <h2 style={{ margin: '32px 0 16px' }}>Workspace tools</h2>
        <section className={styles.grid} aria-label="Workspace shortcuts" style={{ marginBottom: 28 }}>
          {linkedArtisanRole ? (
            <Link href="/artisan-business" className={styles.projectCard}>
              <div className={styles.cardTop}>
                <span className={styles.category}>Provider business</span>
              </div>
              <div className={styles.shortcutVisual} aria-hidden="true"><Image src="/images/my-projects/planning.webp" alt="" fill unoptimized sizes="(max-width:900px) 100vw, 48vw" /></div>
              <h2>Artisan Business Workspace</h2>
              <p className={styles.description}>Track Skills Connect Pro opportunities, responses, selected jobs and provider-plan access from your business dashboard.</p>
              <div className={styles.open}><span>Open artisan workspace</span><ArrowRight size={19} /></div>
            </Link>
          ) : (
            <Link href="/join" className={styles.projectCard}>
              <div className={styles.cardTop}>
                <span className={styles.category}>Provider network</span>
              </div>
              <div className={styles.shortcutVisual} aria-hidden="true"><Image src="/images/my-projects/planning.webp" alt="" fill unoptimized sizes="(max-width:900px) 100vw, 48vw" /></div>
              <h2>Join as a provider</h2>
              <p className={styles.description}>Customer and provider access can share one login, but provider tools are activated only after your service-provider application is reviewed and linked.</p>
              <div className={styles.open}><span>Apply to join</span><ArrowRight size={19} /></div>
            </Link>
          )}

          <Link href="/materials" className={styles.projectCard}>
            <div className={styles.cardTop}>
              <span className={styles.category}>Project materials</span>
            </div>
            <div className={styles.shortcutVisual} aria-hidden="true"><Image src="/images/my-projects/materials.webp" alt="" fill unoptimized sizes="(max-width:900px) 100vw, 48vw" /></div>
            <h2>Materials & Procurement</h2>
            <p className={styles.description}>See material lists across your projects. Materials are created and edited inside each project, then collected here for quick access.</p>
            <div className={styles.open}><span>Open materials workspace</span><ArrowRight size={19} /></div>
          </Link>

          {showHardwareQuotes && (          <Link href="/hardware-quotations" className={styles.projectCard}>
            <div className={styles.cardTop}>
              <span className={styles.category}>Procurement</span>
            </div>
            <div className={styles.shortcutVisual} aria-hidden="true"><Image src="/images/my-projects/documents-board.webp" alt="" fill unoptimized sizes="(max-width:900px) 100vw, 48vw" /></div>
            <h2>Hardware Quotations</h2>
            <p className={styles.description}>See material-price requests and compare quotations sent back by participating hardware suppliers.</p>
            <div className={styles.open}><span>Open hardware quotations</span><ArrowRight size={19} /></div>
          </Link>)}
        </section>
      </div>
    </main>
  );
}

function AccountNav({ hasArtisanAccess = false }: { hasArtisanAccess?: boolean }) {
  return (
    <nav className={`${styles.nav} ${styles.accountNav}`} aria-label="Account navigation"><div className={styles.navInner}>
      <Link href="/"><Image src="/logo-new.svg" alt="Skills Connect Pro" width={210} height={56} priority /></Link>
      <div className={styles.navActions}>
        <Link href="/" className={styles.navLink}>Home</Link>
        {hasArtisanAccess
          ? <Link href="/artisan-business" className={styles.navLink}>Artisan Business</Link>
          : <Link href="/join" className={styles.navLink}>Join as provider</Link>}
        <Link href="/materials" className={styles.navLink}>Materials</Link>
        {hardwareQuotesEnabled() && (        <Link href="/hardware-quotations" className={styles.navLink}>Hardware Quotes</Link>)}
        <Link href="/plans" className={styles.navLink}>Plans</Link>
      </div>
      <div className={styles.accountControls}>
        <WorkspaceThemeToggle />
        <form action="/auth/sign-out" method="post"><button className={styles.signOut}><LogOut size={16} aria-hidden="true" /><span>Sign out</span></button></form>
      </div>
    </div></nav>
  );
}
