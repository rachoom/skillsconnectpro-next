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
import { resetProjectView, restoreProjectView } from './project-view-actions';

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

export default async function MyProjectsPage({ searchParams }: Props) {
  const params = await searchParams;
  const showHardwareQuotes = hardwareQuotesEnabled();
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect('/sign-in?next=/my-projects');

  const [{ data: allProjects, error }, { data: roles }, { data: subscriptions }, accountResult] = await Promise.all([
    supabase.from('projects').select('id,title,customer_description,category,status,location_text,estimated_min,estimated_max,estimate_currency,created_at,updated_at').order('updated_at', { ascending: false }),
    supabase.from('account_roles').select('role,status,is_primary,linked_artisan_id').eq('user_id', user.id),
    supabase.from('account_subscriptions').select('plan_code,ends_at,starts_at').eq('user_id', user.id).eq('status', 'active').order('starts_at', { ascending: false }).limit(1),
    supabase.auth.getUser(),
  ]);

  // This metadata is a personal display preference only; access remains subject to RLS.
  const rawBaseline = accountResult.data?.user?.id === user.id
    ? accountResult.data.user.user_metadata?.my_projects_view_baseline : null;
  const parsedBaseline = typeof rawBaseline === 'string' ? Date.parse(rawBaseline) : NaN;
  const baseline = Number.isFinite(parsedBaseline) && parsedBaseline <= Date.now() ? parsedBaseline : null;
  const currentProjects = (allProjects ?? []).filter(project => baseline === null || Date.parse(project.created_at) >= baseline);
  const earlierProjects = (allProjects ?? []).filter(project => baseline !== null && Date.parse(project.created_at) < baseline);
  const historyView = baseline !== null && params.history === 'earlier';
  const projects = historyView ? earlierProjects : currentProjects;
  const activeProjects = currentProjects.filter(project => !['completed', 'cancelled'].includes(project.status)).length;
  const viewChange = typeof params.view === 'string' ? params.view : null;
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
    <main className={styles.page} data-workspace-shell>
      <AccountNav hasArtisanAccess={Boolean(linkedArtisanRole)} />
      <div className={styles.shell}>
        {claimState === 'saved' && <div className={styles.notice}>Project saved. You can now reopen it from any device.</div>}
        {claimState === 'failed' && <div className={styles.error}>We could not attach that guest project. Its original secure project link still works.</div>}
        {dashboardState === 'not-authorised' && <div className={styles.error} role="alert">This dashboard could not be opened with your current account. Please check that you are signed in to the account that owns the project, or use your original secure project link.</div>}
        {dashboardState === 'unavailable' && <div className={styles.error} role="alert">We could not open your project dashboard right now. Your saved project has not been changed. Please try Open Project Dashboard again, or use Manage Project.</div>}
        {error && <div className={styles.error}>Your workspace could not be loaded: {error.message}</div>}

        <section className={styles.hero}>
          <div>
            <span className={styles.eyebrow}>Private project workspace</span>
            <h1>My Projects</h1>
            <p>Manage your project briefs, estimates, materials and documents in one place.</p>
          </div>
          <Link href="/assistant" className={styles.primaryLink}><Sparkles size={17} /> Start with the AI Assistant</Link>
        </section>

        <section className={styles.stats} aria-label="Account summary">
          <div className={styles.stat}><i className={styles.statIcon}><FolderKanban aria-hidden="true" /></i><span>Total projects</span><strong>{currentProjects.length}</strong></div>
          <div className={styles.stat}><i className={styles.statIcon}><LayoutDashboard aria-hidden="true" /></i><span>Active projects</span><strong>{activeProjects}</strong></div>
          <div className={styles.stat}><i className={styles.statIcon}><Sparkles aria-hidden="true" /></i><span>Current plan</span><strong style={{ fontSize: '1.05rem' }}>{activePlanLabel}</strong>{activePlan?.ends_at && <small>Until {new Date(activePlan.ends_at).toLocaleDateString('en-ZA', { dateStyle: 'medium' })}</small>}</div>
          <div className={styles.stat}><i className={styles.statIcon}><ShieldCheck aria-hidden="true" /></i><span>Account access</span><strong style={{ fontSize: '1.05rem', textTransform: 'capitalize' }}>{roleLabels.join(' · ') || 'Customer'}</strong></div>
        </section>

        {viewChange === 'reset' && <div className={styles.notice} role="status">Your new project view has started. Earlier projects are preserved.</div>}
        {viewChange === 'restored' && <div className={styles.notice} role="status">Full project history restored.</div>}
        {(viewChange === 'error' || accountResult.error) && <div className={styles.error} role="alert">Your project view preference could not be saved or loaded. Please refresh and try again. No projects were deleted.</div>}
        <section className={styles.projectViewControls} aria-label="Project history controls">
          <div>
            <strong>{baseline === null ? 'Start a fresh project view' : 'Fresh project view'}</strong>
            <p className={styles.subtle}>{baseline === null ? 'Reset the visible counters and move earlier projects into a separate view.' : 'Counting projects created since ' + new Date(baseline).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' }) + ' SAST.'} Earlier records and active jobs are not deleted or cancelled.</p>
          </div>
          <div className={styles.projectViewActions}>
            {baseline !== null && <Link className={styles.secondaryProjectAction} href={historyView ? '/my-projects' : '/my-projects?history=earlier'}>{historyView ? 'Current projects' : 'Earlier projects (' + earlierProjects.length + ')'}</Link>}
            <form action={resetProjectView}><button type="submit" className={styles.secondaryProjectAction}>{baseline === null ? 'Start fresh' : 'Reset counters again'}</button></form>
            {baseline !== null && <form action={restoreProjectView}><button type="submit" className={styles.secondaryProjectAction}>Restore full history</button></form>}
          </div>
        </section>
        <h2 id="saved-projects-heading" style={{ margin: '28px 0 16px' }}>{historyView ? 'Earlier projects' : 'Your projects'}</h2>
        <section className={styles.grid} aria-labelledby="saved-projects-heading">
          {(projects ?? []).map((project) => (
            <article className={styles.projectCard} key={project.id}>
              <div className={styles.cardTop}>
                <span className={styles.category}>{project.category}</span>
                <span className={styles.status}>{customerProjectStatusLabel(project.status)}</span>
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
              <h2>{historyView ? 'No earlier projects' : 'Your first workspace is ready when you are.'}</h2>
              <p>{historyView ? 'Projects created before your reset will appear here.' : 'Use the AI Project Assistant to clarify a job, build a preliminary estimate and save it as a project.'}</p>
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
              <BriefcaseBusiness size={28} />
              <h2>Artisan Business Workspace</h2>
              <p className={styles.description}>Track Skills Connect Pro opportunities, responses, selected jobs and provider-plan access from your business dashboard.</p>
              <div className={styles.open}><span>Open artisan workspace</span><ArrowRight size={19} /></div>
            </Link>
          ) : (
            <Link href="/join" className={styles.projectCard}>
              <div className={styles.cardTop}>
                <span className={styles.category}>Provider network</span>
              </div>
              <BriefcaseBusiness size={28} />
              <h2>Join as a provider</h2>
              <p className={styles.description}>Customer and provider access can share one login, but provider tools are activated only after your service-provider application is reviewed and linked.</p>
              <div className={styles.open}><span>Apply to join</span><ArrowRight size={19} /></div>
            </Link>
          )}

          <Link href="/materials" className={styles.projectCard}>
            <div className={styles.cardTop}>
              <span className={styles.category}>Project materials</span>
            </div>
            <PackageOpen size={28} />
            <h2>Materials & Procurement</h2>
            <p className={styles.description}>See material lists across your projects. Materials are created and edited inside each project, then collected here for quick access.</p>
            <div className={styles.open}><span>Open materials workspace</span><ArrowRight size={19} /></div>
          </Link>

          {showHardwareQuotes && (          <Link href="/hardware-quotations" className={styles.projectCard}>
            <div className={styles.cardTop}>
              <span className={styles.category}>Procurement</span>
            </div>
            <PackageSearch size={28} />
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
