import { planRand } from '@/services/planPrices.mjs';
import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import {ProviderReferralCard} from '@/components/ProviderReferralCard';
import type { Metadata } from 'next';
import Image from 'next/image';
import { ProviderStatImage } from './provider-stat-image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  Clock3,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  Award,
  LockKeyhole,
  LogOut,
  UserRoundCheck,
  WalletCards,
  Wrench,
} from 'lucide-react';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { assistantConversationEnabled } from '@/services/marketplaceAssistant';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { loadProviderLeadAccess } from '@/services/marketplace/providerResponses';
import { WorkspaceThemeToggle } from '../my-projects/workspace-theme-toggle';
import { ProviderBillingControls } from './provider-billing-controls';
import { ProviderAvailabilityControl } from '@/components/ProviderAvailabilityControl';
import { effectiveAvailability } from '@/services/marketplace/providerAvailabilityPolicy.js';
import { providerAchievements } from '@/services/marketplace/providerAchievements.js';
import { providerPerformance, formatResponseTime } from '@/services/marketplace/providerPerformance.js';
import styles from '../my-projects/workspace.module.css';
import businessStyles from './business-console.module.css';
import './provider-gold.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Artisan Business Workspace | Skills Connect Pro',
  description: 'Track provider opportunities, responses, selected jobs and lead access.',
};

type ProjectSummary = {
  id: string;
  title: string;
  category: string;
  location_text: string;
  status: string;
  urgency: string;
  preferred_date: string | null;
};

function displayName(profile: {
  name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
}) {
  return profile.name?.trim()
    || [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim()
    || 'Service provider';
}

function planLabel(code?: string | null) {
  if (code === 'starter_monthly') return 'Starter';
  if (code === 'growth_monthly') return 'Growth';
  if (code === 'pro_monthly') return 'Pro';
  if (code?.startsWith('lead_pack_')) return 'Lead pack';
  return 'Free lead access';
}

export default async function ArtisanBusinessPage() {
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect('/sign-in?next=/artisan-business');

  const [{ data: roles }, { data: applications }] = await Promise.all([
    supabase
      .from('account_roles')
      .select('role,status,linked_artisan_id')
      .eq('user_id', user.id),
    supabase
      .from('artisan_applications')
      .select('id,status,trade,location,created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1),
  ]);

  const artisanRole = (roles ?? []).find(
    (role) => role.role === 'artisan' && role.status === 'active' && role.linked_artisan_id,
  );
  const latestApplication = applications?.[0] ?? null;

  if (!artisanRole?.linked_artisan_id) {
    const pending = latestApplication?.status === 'pending';

    return (
      <main className={`${styles.page} ${businessStyles.businessPage}`} data-workspace-shell data-workspace-content data-provider-gold tabIndex={-1}>
        <nav className={`${styles.nav} ${businessStyles.businessNav}`}>
          <div className={styles.navInner}>
            <div className={businessStyles.brandCluster}>
              <Link href="/"><Image src="/logo-new.svg" alt="Skills Connect Pro" width={210} height={56} priority /></Link>
              <span className={businessStyles.businessMode}><BriefcaseBusiness size={14} aria-hidden="true" /><span>Business mode</span></span>
            </div>
            <div className={styles.navActions}>
              <Link href="/my-projects" className={styles.navLink}>My Projects</Link>
              <WorkspaceThemeToggle />
              <form action="/auth/sign-out" method="post"><button className={styles.signOut} aria-label="Sign out"><LogOut size={17} aria-hidden="true"/><span>Sign out</span></button></form>
            </div>
          </div>
        </nav>

        <div className={styles.shell}><WorkspaceMenu visualIcons showLauncher title="Provider workspace" items={[{id:'access',visualIcon:'team',label:'Provider access',href:'#provider-access'},{id:'join',visualIcon:'partners',label:'Provider application',href:'/join'}]} workspaces={[{id:'projects',label:'My Projects',href:'/my-projects'},{id:'property',label:'Property Management',href:'/property-management',visualIcon:'properties'},{id:'home',label:'Home',href:'/'}]}/>
          <section id="provider-access" className={`${styles.hero} ${businessStyles.businessHero}`} data-gold-card="hero">
            <div>
              <span className={styles.eyebrow} data-gold-label>Provider access</span>
              <h1>Artisan tools stay separate until you join the provider network.</h1>
              <p>Your customer account can also become a provider account, but Skills Connect Pro activates business tools only after provider onboarding and approval.</p>
            </div>
          </section>

          <section className={styles.panelGrid}>
            <div className={styles.panel} data-gold-card>
              {pending ? <Clock3 size={30} /> : <BriefcaseBusiness size={30} />}
              <h2>{pending ? 'Application under review' : 'Want to offer your services too?'}</h2>
              <p className={styles.subtle}>
                {pending
                  ? (latestApplication.trade || 'Provider') + ' application is pending review. Once approved, this same login will automatically unlock the Artisan Business Workspace.'
                  : 'Apply as a service provider using the same account. Your homeowner projects remain private and separate from your provider business activity.'}
              </p>
              {!pending && (
                <Link href="/join" className={styles.primaryLink} data-gold-action style={{ display: 'inline-flex', marginTop: 18 }}>
                  Join as a provider <ArrowRight size={17} />
                </Link>
              )}
            </div>

            <aside className={styles.sidePanel} data-gold-card>
              <ShieldCheck />
              <h2>One login, two roles</h2>
              <p className={styles.subtle}>You do not need a second email address. Customer access and provider access can coexist, but each role has its own workspace and permissions.</p>
              <Link href="/my-projects" className={styles.secondaryAction} data-gold-outline style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 18 }}>
                Back to My Projects
              </Link>
            </aside>
          </section>
        </div>
      </main>
    );
  }

  const providerId = Number(artisanRole.linked_artisan_id);
  const admin = getSupabaseAdmin();

  const [
    profileResult,
    invitationsResult,
    responsesResult,
    matchesResult,
    entitlementsResult,
    availabilityResult,
  ] = await Promise.all([
    admin.from('artisans')
      .select('id,name,first_name,last_name,category,location,verified,approval_status,status,rating,marketplace_rating,marketplace_review_count')
      .eq('id', providerId)
      .maybeSingle(),
    admin.from('lead_invitations')
      .select('id,project_id,status,wave_number,sent_at,delivered_at,viewed_at,response_deadline,created_at')
      .eq('provider_id', providerId)
      .order('created_at', { ascending: false })
      .limit(40),
    admin.from('provider_responses')
      .select('id,lead_invitation_id,project_id,response_type,estimate_min,estimate_max,estimate_currency,created_at')
      .eq('provider_id', providerId)
      .order('created_at', { ascending: false })
      .limit(40),
    admin.from('project_matches')
      .select('id,project_id,status,selected_at,contact_released_at,completion_reported_at,final_price,final_price_currency,created_at')
      .eq('provider_id', providerId)
      .order('created_at', { ascending: false })
      .limit(40),
    admin.from('subscription_entitlements')
      .select('id,plan_code,status,qualified_leads_used,qualified_leads_limit,starts_at,ends_at,metadata')
      .eq('subject_type', 'provider')
      .eq('subject_id', String(providerId))
      .in('status', ['trial', 'active'])
      .order('created_at', { ascending: false }),
    admin.from('provider_availability')
      .select('availability_status,available_until,accepts_emergency_jobs,accepts_planned_work,maximum_travel_km,last_confirmed_at')
      .eq('provider_id', providerId)
      .maybeSingle(),
  ]);

  for (const result of [profileResult, invitationsResult, responsesResult, matchesResult, entitlementsResult, availabilityResult]) {
    if (result.error) console.error('Artisan workspace data warning:', result.error.message);
  }

  const profile = profileResult.data;
  if (!profile) redirect('/my-projects');

  const invitations = invitationsResult.data ?? [];
  const responses = responsesResult.data ?? [];
  const matches = matchesResult.data ?? [];
  const entitlements = entitlementsResult.data ?? [];

  const projectIds = Array.from(new Set([
    ...invitations.map((row) => row.project_id),
    ...matches.map((row) => row.project_id),
  ]));

  const projectsResult = projectIds.length
    ? await admin.from('projects')
        .select('id,title,category,location_text,status,urgency,preferred_date')
        .in('id', projectIds)
    : { data: [] as ProjectSummary[], error: null };

  if (projectsResult.error) console.error('Artisan workspace projects warning:', projectsResult.error.message);
  const projects = (projectsResult.data ?? []) as ProjectSummary[];
  const projectById = new Map(projects.map((project) => [project.id, project]));
  const responseByInvitation = new Map(responses.map((response) => [response.lead_invitation_id, response]));
  const invitationByProject = new Map<string, (typeof invitations)[number]>();
  for (const invitation of invitations) {
    if (!invitationByProject.has(invitation.project_id)) {
      invitationByProject.set(invitation.project_id, invitation);
    }
  }

  // Use the same transactional lead allocation calculation as opportunity pages.
  const leadAccess = await loadProviderLeadAccess(providerId).catch(error => { console.error('Provider lead balance unavailable:',error); return null; });
  const openOpportunities = invitations.filter((row) => ['sent', 'delivered', 'viewed'].includes(row.status));
  const workspaceOpportunities = invitations.filter((row) => ['sent', 'delivered', 'viewed', 'accepted'].includes(row.status)).slice(0, 12);
  const selectedJobs = matches.filter((row) => ['selected', 'accepted', 'contact_released', 'in_progress'].includes(row.status));
  const completedJobs = matches.filter((row) => row.status === 'completed');
  const providerPlan = leadAccess?.activePlan?.code ?? null;
  const activeSubscription = entitlements.find((row) => ['starter_monthly','growth_monthly','pro_monthly'].includes(row.plan_code)
    && row.status === 'active' && (!row.ends_at || new Date(row.ends_at).getTime() > Date.now()));
  const availability = availabilityResult.data;
  const providerPlansHref = '/plans?audience=providers&provider=' + providerId;

  const now = Date.now();
  const since = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString();
  const [performanceInvites, performanceResponses, performanceMatches] = await Promise.all([
    admin.from('lead_invitations').select('id,status,created_at,delivered_at,viewed_at,sent_at,response_deadline', { count: 'exact' }).eq('provider_id', providerId).gte('created_at', since).limit(1000),
    admin.from('provider_responses').select('lead_invitation_id,created_at', { count: 'exact' }).eq('provider_id', providerId).gte('created_at', since).limit(1000),
    admin.from('project_matches').select('project_id,status,selected_at,completion_reported_at', { count: 'exact' }).eq('provider_id', providerId).or(`selected_at.gte.${since},completion_reported_at.gte.${since}`).limit(1000),
  ]);
  const performanceReady = [performanceInvites, performanceResponses, performanceMatches].every(result => !result.error && result.count !== null && result.count === (result.data?.length ?? 0));
  const performance = performanceReady ? providerPerformance(performanceInvites.data ?? [], performanceResponses.data ?? [], performanceMatches.data ?? [], { since, now }) : null;

  const achievements = providerAchievements(performance);
  const referral=await admin.rpc('scp_provider_referral_report',{p_provider_id:providerId});
  const referralCounts=referral.error?null:referral.data?.providers?.[0]??{submitted:0,invited:0,responded:0,selected:0,fulfilled:0};

  return (
    <main className={`${styles.page} ${businessStyles.businessPage}`} data-workspace-shell data-workspace-content data-provider-gold tabIndex={-1}>
      <nav className={`${styles.nav} ${businessStyles.businessNav}`}>
        <div className={styles.navInner}>
          <div className={businessStyles.brandCluster}>
              <Link href="/"><Image src="/logo-new.svg" alt="Skills Connect Pro" width={210} height={56} priority /></Link>
              <span className={businessStyles.businessMode}><BriefcaseBusiness size={14} aria-hidden="true" /><span>Business mode</span></span>
            </div>
          <div className={styles.navActions}>
            <Link href="/my-projects" className={styles.navLink}>My Projects</Link>
            <Link href={providerPlansHref} className={styles.navLink}>Provider plans</Link>
            <WorkspaceThemeToggle />
            <form action="/auth/sign-out" method="post"><button className={styles.signOut} aria-label="Sign out"><LogOut size={17} aria-hidden="true"/><span>Sign out</span></button></form>
          </div>
        </div>
      </nav>

      <div className={styles.shell}><WorkspaceMenu visualIcons showLauncher title="Artisan Business" items={[{id:'business-tools',visualIcon:'documents',label:'Quotations, jobs & invoices',href:'/artisan-business/tools'},{id:'overview',visualIcon:'workspace',label:'Business overview',href:'#provider-overview'},{id:'availability',visualIcon:'scheduling',label:'Availability & job preferences',href:'#provider-availability'},{id:'opportunities',visualIcon:'maintenance',label:'Incoming opportunities & responses',href:'#provider-opportunities'},{id:'jobs',visualIcon:'contractors',label:'Selected & current jobs',href:'#provider-jobs'},{id:'profile',visualIcon:'team',label:'Provider profile',href:'#provider-profile'},{id:'activity',visualIcon:'reports',label:'Business activity',href:'#provider-activity'},{id:'performance',visualIcon:'performance',label:'Performance dashboard',href:'#provider-performance-heading'},{id:'achievements',visualIcon:'partners',label:'Your achievements',href:'#provider-achievements-heading'},...(profile.status==='active'&&profile.approval_status==='approved'?[{id:'share',visualIcon:'partners',label:'Share your business link',href:'#provider-referrals'}]:[]),{id:'plans',visualIcon:'rent',label:'Provider plans & billing',href:providerPlansHref},...(assistantConversationEnabled()?[{id:'assistant',visualIcon:'assistant',label:'Provider AI Assistant',href:'/assistant?intent=provider'}]:[])]} workspaces={[{id:'projects',label:'My Projects',href:'/my-projects'},{id:'property',label:'Property Management',href:'/property-management',visualIcon:'properties'},{id:'business',label:'SCP Business',href:'/business/workspace'},{id:'home',label:'Home',href:'/'}]}/>
        <section id="provider-overview" className={`${styles.hero} ${businessStyles.businessHero}`} data-gold-card="hero">
          <div>
            <span className={styles.eyebrow} data-gold-label>Artisan Business Workspace</span>
            <h1>{displayName(profile)}</h1>
            <p>Track incoming opportunities, responses and jobs in one place.</p>
            <div data-gold-hero-actions><Link href="/artisan-business/tools" className={businessStyles.workspaceAction} data-gold-action>Business tools: customers, quotations, jobs & invoices <ArrowRight size={16} /></Link>
            {assistantConversationEnabled() && <Link href="/assistant?intent=provider" className={businessStyles.workspaceAction} data-gold-action>
              Ask the provider assistant <ArrowRight size={16} />
            </Link>}</div>
            <div className={businessStyles.heroMeta} aria-label="Provider business status">
              <span className={businessStyles.heroChip} data-gold-chip><BriefcaseBusiness size={13} aria-hidden="true" /> {profile.category || 'Service provider'}</span>
              <span className={businessStyles.heroChip} data-gold-chip><UserRoundCheck size={13} aria-hidden="true" /> {profile.verified ? 'Verified profile' : 'Verification pending'}</span>
              <span className={businessStyles.heroChip} data-gold-chip><Clock3 size={13} aria-hidden="true" /> {effectiveAvailability(availability) === 'unknown' ? 'Availability not set' : effectiveAvailability(availability).replaceAll('_', ' ')}</span>
            </div>
          </div>
          <Link href={providerPlansHref} className={styles.primaryLink} data-gold-action>
            <WalletCards size={17} /> {leadAccess?.locked ? 'Unlock more leads' : 'Manage provider plan'}
          </Link>
        </section>

        <div id="provider-availability"><ProviderAvailabilityControl /></div>
        {profile.status==='active'&&profile.approval_status==='approved'&&<ProviderReferralCard providerId={providerId} name={displayName(profile)} counts={referralCounts}/>}
        <section className={businessStyles.growthStrip} data-gold-card><div><span data-gold-label>YOUR BUSINESS · YOUR NEXT OPPORTUNITY</span><h2>{leadAccess?.locked ? 'Keep your business growing' : 'Build momentum with every opportunity'}</h2><p>{leadAccess ? leadAccess.locked ? leadAccess.limitMessage : leadAccess.hasPaidAccess ? 'Your paid access is active. Keep managing your opportunities and growing your reputation.' : `${leadAccess.freeLeadsRemaining} of ${leadAccess.freeLeadLimit} complimentary leads remaining for new qualifying replies. Your workspace stays available even when your allowance is used.` : 'Lead balance is temporarily unavailable. Your existing workspace remains accessible.'}</p></div><Link href={providerPlansHref} className={businessStyles.workspaceAction} data-gold-action>{leadAccess?.hasPaidAccess ? 'Compare plans' : 'Explore plans from R'+planRand.starter_monthly+'/month'} <ArrowRight size={16}/></Link></section>

        <section className={`${styles.stats} ${businessStyles.businessStats}`} aria-label="Provider business summary">
          <div className={styles.stat} data-gold-card="stat"><i className={`${styles.statIcon} ${businessStyles.providerStatIcon}`} data-gold-icon aria-hidden="true"><ProviderStatImage src="/images/business/icons/maintenance.webp" alt="" width={240} height={192} unoptimized /></i><span>Open opportunities</span><strong>{openOpportunities.length}</strong></div>
          <div className={styles.stat} data-gold-card="stat"><i className={`${styles.statIcon} ${businessStyles.providerStatIcon}`} data-gold-icon aria-hidden="true"><ProviderStatImage src="/images/business/icons/documents.webp" alt="" width={240} height={192} unoptimized /></i><span>Responses sent</span><strong>{responses.length}</strong></div>
          <div className={styles.stat} data-gold-card="stat"><i className={`${styles.statIcon} ${businessStyles.providerStatIcon}`} data-gold-icon aria-hidden="true"><ProviderStatImage src="/images/business/icons/contractors.webp" alt="" width={240} height={192} unoptimized /></i><span>Active jobs</span><strong>{selectedJobs.length}</strong></div>
          <div className={styles.stat} data-gold-card="stat"><i className={`${styles.statIcon} ${businessStyles.providerStatIcon}`} data-gold-icon aria-hidden="true"><ProviderStatImage src="/images/business/icons/rent.webp" alt="" width={240} height={192} unoptimized /></i><span>Lead access</span><strong style={{ fontSize: '1.05rem' }}>{planLabel(providerPlan)}</strong></div>
        </section>

        {activeSubscription && (
          <ProviderBillingControls
            plan={planLabel(activeSubscription.plan_code)}
            limit={Number(activeSubscription.qualified_leads_limit ?? (activeSubscription.plan_code === 'pro_monthly' ? 100 : activeSubscription.plan_code === 'growth_monthly' ? 40 : 15))}
            remaining={Math.max(0, Number(activeSubscription.qualified_leads_limit ?? (activeSubscription.plan_code === 'pro_monthly' ? 100 : activeSubscription.plan_code === 'growth_monthly' ? 40 : 15)) - Number(activeSubscription.qualified_leads_used || 0))}
            periodEnd={activeSubscription.ends_at}
            cancellationPending={Boolean((activeSubscription as { metadata?: { cancel_at_period_end?: boolean } }).metadata?.cancel_at_period_end)}
          />
        )}

        <section className={styles.panelGrid}>
          <div id="provider-opportunities" className={`${styles.panel} ${businessStyles.opportunityPanel}`} data-gold-card>
            <span className={`${styles.eyebrow} ${businessStyles.panelLabel}`} data-gold-label><BriefcaseBusiness size={14} aria-hidden="true" /> Incoming work</span>
            <h2>Opportunities</h2>
            <p className={styles.subtle}>New jobs and your recent responses. Customer contact remains protected until you are selected.</p>
            <div className={styles.list}>
              {workspaceOpportunities.map((invitation) => {
                const project = projectById.get(invitation.project_id);
                const response = responseByInvitation.get(invitation.id);
                return (
                  <div className={styles.row} data-gold-row key={invitation.id}>
                    <div>
                      <strong>{project?.title ?? 'Customer opportunity'}</strong>
                      <small>{[project?.category, project?.location_text, invitation.status.replaceAll('_', ' ')].filter(Boolean).join(' · ')}</small>
                      {response && <small>Response: {response.response_type.replaceAll('_', ' ')}</small>}
                    </div>
                    <div className={businessStyles.rowActions}>
                      <span className={styles.status}>{response ? 'responded' : 'new'}</span>
                      <Link href={`/artisan-business/opportunity/${invitation.id}`} className={businessStyles.workspaceAction} data-gold-action>
                        {response ? 'Update response' : 'Respond here'} <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                );
              })}
              {!workspaceOpportunities.length && <p className={styles.subtle}>No active or recently responded opportunities right now. New matched jobs will appear here automatically.</p>}
            </div>
            <div className={businessStyles.consoleHint} data-gold-row>
              Respond directly from Business Mode using the button above. Your secure WhatsApp opportunity link remains available as a fallback when you are away from your account.
            </div>
          </div>

          <aside id="provider-profile" className={`${styles.sidePanel} ${businessStyles.profilePanel}`} data-gold-card>
            <UserRoundCheck />
            <h2>Provider profile</h2>
            <p className={styles.subtle}>{profile.category || 'Service provider'} · {profile.location || 'Service area not set'}</p>
            <div className={styles.list}>
              <div className={styles.row} data-gold-row><div><strong>Verification</strong><small>Marketplace profile</small></div><span className={styles.status}>{profile.verified ? 'verified' : 'pending'}</span></div>
              <div className={styles.row} data-gold-row><div><strong>Availability</strong><small>Last provider setting</small></div><span>{effectiveAvailability(availability).replaceAll('_', ' ')}</span></div>
              <div className={styles.row} data-gold-row><div><strong>Monthly leads / once-off credits remaining</strong><small>Viewing, declining and editing a reply do not use additional credits.</small></div><span className={styles.amount} data-gold-label>{leadAccess ? (leadAccess.subscriptionRemaining ?? 0)+' / '+(leadAccess.packRemaining ?? 0) : '—'}</span></div><div className={styles.row} data-gold-row><div><strong>Free leads remaining</strong><small>First qualifying reply only · {leadAccess?.freeLeadLimit ?? '—'} complimentary</small></div><span className={styles.amount} data-gold-label>{leadAccess?.freeLeadsRemaining ?? '—'}</span></div>
            </div>
          </aside>
        </section>

        <section className={styles.panelGrid} style={{ marginTop: 22 }}>
          <div id="provider-jobs" className={`${styles.panel} ${businessStyles.jobsPanel}`} data-gold-card>
            <span className={`${styles.eyebrow} ${businessStyles.panelLabel}`} data-gold-label><CheckCircle2 size={14} aria-hidden="true" /> Won work</span>
            <h2>Selected & current jobs</h2>
            <div className={styles.list}>
              {selectedJobs.map((match) => {
                const project = projectById.get(match.project_id);
                const invitation = invitationByProject.get(match.project_id);
                return (
                  <div className={styles.row} data-gold-row key={match.id}>
                    <div>
                      <strong>{project?.title ?? 'Selected customer job'}</strong>
                      <small>{[project?.category, project?.location_text, match.status.replaceAll('_', ' ')].filter(Boolean).join(' · ')}</small>
                    </div>
                    <div className={businessStyles.rowActions}>
                      <CheckCircle2 size={19} />
                      {invitation && (
                        <Link href={`/artisan-business/opportunity/${invitation.id}`} className={businessStyles.workspaceAction} data-gold-action>
                          Open job folder <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
              {!selectedJobs.length && <p className={styles.subtle}>Jobs a customer selects you for will appear here.</p>}
            </div>
          </div>

          <aside id="provider-activity" className={`${styles.sidePanel} ${businessStyles.activityPanel}`} data-gold-card>
            <MessageSquareText />
            <h2>Business activity</h2>
            <div className={styles.list}>
              <div className={styles.row} data-gold-row><div><strong>{completedJobs.length}</strong><small>Completed marketplace jobs</small></div><Wrench size={18} /></div>
              <div className={styles.row} data-gold-row><div><strong>{responses.length}</strong><small>Total responses submitted</small></div><MessageSquareText size={18} /></div>
              <div className={styles.row} data-gold-row><div><strong>{profile.marketplace_review_count ?? 0}</strong><small>Marketplace reviews</small></div><Sparkles size={18} /></div>
            </div>
          </aside>
        </section>
        <section className={businessStyles.performance} data-gold-card aria-labelledby="provider-performance-heading">
          <div className={businessStyles.performanceHeader}>
            <div><span className={businessStyles.performanceEyebrow} data-gold-label><Sparkles size={15} aria-hidden="true" /> YOUR BUSINESS MOMENTUM</span><h2 id="provider-performance-heading">Performance dashboard</h2><p>Track your progress from opportunities to completed jobs.</p></div>
            <span className={businessStyles.performancePeriod}>Last 90 days · Private</span>
          </div>
          {performance ? <>
            <div className={businessStyles.performanceGrid} data-gold-grid>
              <div><BriefcaseBusiness size={19} aria-hidden="true" /><span>Opportunities received</span><strong>{performance.received}</strong><small>Confirmed delivery or reply</small></div>
              <div><MessageSquareText size={19} aria-hidden="true" /><span>Opportunities answered</span><strong>{performance.answered}</strong><small>Includes polite declines</small></div>
              <div><ShieldCheck size={19} aria-hidden="true" /><span>Response rate</span><strong>{performance.responseRate === null ? 'Not yet' : `${performance.responseRate}%`}</strong><small>{performance.observed ? `${performance.answered} of ${performance.observed} assessed` : 'No assessed opportunities yet'}</small></div>
              <div><Clock3 size={19} aria-hidden="true" /><span>Average response time</span><strong>{formatResponseTime(performance.averageMinutes)}</strong><small>{performance.timeSamples ? `From delivery or send · ${performance.timeSamples} replies` : 'Waiting for timed replies'}</small></div>
              <div><UserRoundCheck size={19} aria-hidden="true" /><span>Jobs selected</span><strong>{performance.selected}</strong><small>Customer selections</small></div>
              <div><CheckCircle2 size={19} aria-hidden="true" /><span>Jobs completed</span><strong>{performance.completed}</strong><small>Recorded marketplace completions</small></div>
            </div>
            <div className={businessStyles.performanceGoal} data-gold-row>
              <div className={businessStyles.goalHeader}><span><Sparkles size={18} aria-hidden="true" /> Response milestone</span><strong>{Math.min(3, performance.answered)} / 3</strong></div>
              <progress max={3} value={Math.min(3, performance.answered)} aria-label="Progress towards three responses in the last 90 days" />
              <p>{performance.answered >= 3 ? 'Milestone reached! Keep responding consistently.' : performance.received === 0 ? 'Your journey starts with your first matched opportunity. No performance rating is assigned yet.' : 'Reply to three opportunities, including those you cannot take on.'}</p>
              {performance.pending > 0 && <p>{performance.pending} delivered {performance.pending === 1 ? 'opportunity is' : 'opportunities are'} still awaiting your reply.</p>}
            </div>
            <p className={businessStyles.performanceNote}>Response rate excludes failed or unconfirmed delivery, cancelled requests without replies and invitations still within their response window. These insights are not a public reliability rating.</p>
          </> : <p className={businessStyles.performanceNote} role="status">Performance insights are temporarily unavailable. Your opportunities and jobs remain accessible.</p>}
        </section>
        <section className={businessStyles.performance} data-gold-card aria-labelledby="provider-achievements-heading">
          <div className={businessStyles.performanceHeader}>
            <div><span className={businessStyles.performanceEyebrow} data-gold-label><Award size={16} aria-hidden="true" /> EARNED, NOT PURCHASED</span><h2 id="provider-achievements-heading">Your achievements</h2><p>Build your professional reputation one genuine milestone at a time.</p></div>
            {achievements && <span className={businessStyles.performancePeriod}>{achievements.filter(badge => badge.earned).length} / {achievements.length} earned</span>}
          </div>
          {achievements ? <>
            <div className={businessStyles.achievementGrid}>
              {achievements.map(badge => <article key={badge.id} className={businessStyles.achievementCard} data-gold-row data-earned={badge.earned}>
                <div className={businessStyles.achievementTop}><div className={businessStyles.medallion}>{badge.earned ? <Award size={25} aria-hidden="true" /> : <LockKeyhole size={19} aria-hidden="true" />}</div><span className={businessStyles.achievementStatus}>{badge.earned ? 'Earned' : 'In progress'}</span></div>
                <h3>{badge.name}</h3><p>{badge.description}</p>
                <progress max={badge.target} value={badge.progress} aria-label={badge.name + ' activity progress'} />
                <small>{badge.detail}</small>
              </article>)}
            </div>
            <p className={businessStyles.performanceNote}>Private achievements reflect the last 90 days and can change as activity leaves that window. Progress bars track activity counts; speed and response-rate achievements also require their stated performance targets. These are not public endorsements, and do not change paid access.</p>
          </> : <p className={businessStyles.performanceNote} role="status">Achievements are temporarily unavailable. Your existing opportunities are unchanged.</p>}
        </section>
      </div>
    </main>
  );
}
