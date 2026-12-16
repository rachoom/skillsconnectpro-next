'use client';
import {WorkspaceMenu} from '@/components/WorkspaceMenu';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Copy,
  Loader2,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  Star,
  UserRoundCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import styles from './project-overview.module.css';
import Link from 'next/link';
import { CustomerProjectJourney } from '@/components/CustomerProjectJourney';
import { customerProjectEventLabel, customerProjectPresentation } from '@/services/marketplace/customerProjectPresentation';

type ProviderResponse = {
  id: string;
  providerId: number;
  provider: Record<string, unknown>;
  responseType: string;
  arrivalWindowStart: string | null;
  arrivalWindowEnd: string | null;
  siteVisitFee: number | null;
  estimateMin: number | null;
  estimateMax: number | null;
  estimateCurrency: string;
  providerMessage: string | null;
  customerClarification: string | null;
  customerClarificationAt: string | null;
  validUntil: string | null;
  createdAt: string;
};

type ReleasedProviderContact = {
  id: number;
  name: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
};

type ProjectFeed = {
  project: {
    id: string;
    guestName: string | null;
    title: string;
    customerDescription: string;
    category: string;
    urgency: string;
    serviceLevel: string;
    status: string;
    locationText: string;
    suburb: string | null;
    city: string | null;
    responseTargetAt: string | null;
    estimatedMin: number | null;
    estimatedMax: number | null;
    estimateCurrency: string;
    safetyNotes: string[];
    createdAt: string;
    media: Array<{ path: string; url?: string; type: string; alt?: string; createdAt?: string }>;
  };
  matching: {
    invitationsSent: number;
    invitationCounts: Record<string, number>;
    validResponsesReceived: number;
    providersReviewing: number;
  };
  responses: ProviderResponse[];
  match: {
    id: string;
    providerId: number;
    providerResponseId: string | null;
    status: string;
    selectedAt: string;
    contactReleasedAt: string | null;
  } | null;
  releasedContact: {
    provider: ReleasedProviderContact;
  } | null;
  timeline: Array<{
    id: number;
    eventType: string;
    message: string | null;
    createdAt: string;
  }>;
};

async function readJson(response: Response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Unable to load project.');
  return payload;
}

function formatMoney(value: number | null, currency: string): string {
  if (value === null) return 'Not supplied';
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(value: string | null): string {
  if (!value) return 'Not specified';
  return new Date(value).toLocaleString('en-ZA', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function responseTypeLabel(value: string): string {
  const labels: Record<string, string> = {
    available_now: 'Available now',
    available_today: 'Available later today',
    available_tomorrow: 'Available tomorrow',
    available_this_week: 'Available later this week',
    available_next_week: 'Available next week',
    site_visit: 'Wants to inspect the job first',
    estimate: 'Provided a preliminary estimate',
    need_information: 'Needs more information',
    declined: 'Cannot assist with this job',
  };
  return labels[value] ?? value.replaceAll('_', ' ');
}

function providerName(provider: Record<string, unknown>): string {
  if (typeof provider.name === 'string' && provider.name.trim()) return provider.name;
  if (typeof provider.business_name === 'string' && provider.business_name.trim()) return provider.business_name;
  const firstName = typeof provider.first_name === 'string' ? provider.first_name : '';
  const lastName = typeof provider.last_name === 'string' ? provider.last_name : '';
  return `${firstName} ${lastName}`.trim() || 'Service provider';
}

function providerString(provider: Record<string, unknown>, field: string): string | null {
  return typeof provider[field] === 'string' ? (provider[field] as string) : null;
}

function providerNumber(provider: Record<string, unknown>, field: string): number | null {
  const value = provider[field];
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function whatsappNumber(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('0')) return `27${digits.slice(1)}`;
  return digits;
}

export default function CustomerProjectPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const [accessToken, setAccessToken] = useState('');
  const [feed, setFeed] = useState<ProjectFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectingResponseId, setSelectingResponseId] = useState<string | null>(null);
  const [releasingContact, setReleasingContact] = useState(false);
  const [showReleaseConfirm, setShowReleaseConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [activityExpanded, setActivityExpanded] = useState(false);
  const [clarificationDrafts, setClarificationDrafts] = useState<Record<string, string>>({});
  const [sendingClarificationId, setSendingClarificationId] = useState<string | null>(null);

  useEffect(() => {
    const initialisation = window.setTimeout(() => {
      const token = new URLSearchParams(window.location.search).get('token') ?? '';
      setAccessToken(token);
      if (!token) {
        setError('Open the full private link you received to view this project.');
        setLoading(false);
      }
    }, 0);
    return () => window.clearTimeout(initialisation);
  }, []);

  const loadFeed = useCallback(async (quiet = false) => {
    if (!projectId || !accessToken) return;
    if (!quiet) setLoading(true);

    try {
      const response = await fetch(`/api/projects/${projectId}/responses`, {
        headers: { 'x-project-access-token': accessToken },
        cache: 'no-store',
      });
      if ([401, 403, 404].includes(response.status)) {
        setFeed(null);
        setCanRetry(false);
        setError('Open the full private link you received to view this project.');
        return;
      }
      const payload = await readJson(response);
      setError(null);
      setFeed(payload);
      setLastUpdated(new Date());
    } catch {
      setCanRetry(true);
      setError('We couldn’t load the latest project updates. Check your connection and try again.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [accessToken, projectId]);

  useEffect(() => {
    if (!accessToken) return;
    const initialLoad = window.setTimeout(() => void loadFeed(), 0);
    const interval = window.setInterval(() => void loadFeed(true), 15000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(interval);
    };
  }, [accessToken, loadFeed]);

  const selectedResponseId = feed?.match?.providerResponseId ?? null;
  const selectedResponse = useMemo(
    () => feed?.responses.find((response) => response.id === selectedResponseId) ?? null,
    [feed, selectedResponseId],
  );
  const contactsReleased = Boolean(
    feed?.project.status !== 'cancelled' &&
    feed?.match?.contactReleasedAt &&
    feed?.releasedContact?.provider,
  );
  const projectClosed = Boolean(feed && ['cancelled', 'completed', 'unfulfilled'].includes(feed.project.status));

  const sendClarification = async (responseId: string) => {
    const message = (clarificationDrafts[responseId] || '').trim();
    if (!message) return;
    setSendingClarificationId(responseId);
    setError(null);

    try {
      await readJson(
        await fetch(`/api/projects/${projectId}/responses`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-project-access-token': accessToken,
          },
          body: JSON.stringify({ providerResponseId: responseId, message }),
        }),
      );
      setClarificationDrafts((current) => ({ ...current, [responseId]: '' }));
      await loadFeed(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to send clarification.');
    } finally {
      setSendingClarificationId(null);
    }
  };

  const selectProvider = async (responseId: string) => {
    setSelectingResponseId(responseId);
    setError(null);

    try {
      await readJson(
        await fetch(`/api/projects/${projectId}/select-provider`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-project-access-token': accessToken,
          },
          body: JSON.stringify({ providerResponseId: responseId }),
        }),
      );
      await loadFeed(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to select provider.');
    } finally {
      setSelectingResponseId(null);
    }
  };

  const releaseContact = async () => {
    setReleasingContact(true);
    setError(null);

    try {
      await readJson(
        await fetch(`/api/projects/${projectId}/release-contact`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-project-access-token': accessToken,
          },
          body: JSON.stringify({ confirmShare: true }),
        }),
      );
      setShowReleaseConfirm(false);
      await loadFeed(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to release contact details.');
    } finally {
      setReleasingContact(false);
    }
  };

  const copyProjectLink = async () => {
    const link = new URL(window.location.pathname, window.location.origin);
    link.searchParams.set('token', accessToken);
    try {
      await navigator.clipboard.writeText(link.href);
      setCopyMessage('Private link copied. Keep it for your own use.');
    } catch {
      setCopyMessage('Copy the link from your address bar and keep it for your own use.');
    }
  };

  const openJobControls = () => {
    const controls = document.getElementById('job-status-controls');
    if (controls) controls.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
  };

  const openProviderResponses = () => {
    document.getElementById('provider-responses')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (loading) {
    return (
      <main className={styles.loadingPage}>
        <div className={styles.loadingCard}>
          <div className={styles.loadingIcon}><Loader2 className="animate-spin" size={30} /></div>
          <strong>Opening your project</strong>
          <p>Preparing the latest provider activity…</p>
        </div>
      </main>
    );
  }

  if (error && !feed) {
    return (
      <main className={styles.loadingPage}>
        <section className={styles.errorCard}>
          <AlertTriangle size={34} />
          <h1>Project unavailable</h1>
          <p>{error}</p>
          <div className={styles.recoveryActions}>
            {canRetry && <button className={styles.refreshButton} onClick={() => void loadFeed()}>Try again</button>}
            <Link href="/my-projects" className={styles.refreshButton}>Open My Projects</Link>
          </div>
        </section>
      </main>
    );
  }

  if (!feed) return null;
  const project = feed.project;
  const responseCount = feed.matching.validResponsesReceived;
  const hasResponses = responseCount > 0;
  const hasSelection = Boolean(feed.match?.providerResponseId);
  const releasedProvider = project.status === 'cancelled' ? null : feed.releasedContact?.provider ?? null;
  const selectedName = selectedResponse ? providerName(selectedResponse.provider) : 'the selected provider';
  const presentation = customerProjectPresentation({ status: project.status, responses: responseCount, invited: feed.matching.invitationsSent, reviewing: feed.matching.providersReviewing, selected: hasSelection, connected: contactsReleased });
  const whatsappHref = releasedProvider?.whatsapp
    ? `https://wa.me/${whatsappNumber(releasedProvider.whatsapp)}?text=${encodeURIComponent(
        `Hi ${releasedProvider.name}, I selected you through Skills Connect Pro for my project: ${project.title}.`,
      )}`
    : null;

  return (
    <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1} data-project-closed={presentation.closed}>
      <div className={styles.shell}><WorkspaceMenu title="Project dashboard" items={[{id:'overview',label:'Project overview',href:'#project-overview'},{id:'responses',label:'Provider responses',href:'#provider-responses'},{id:'workspace',label:'Project workspace',href:`/my-projects/${project.id}`}]} workspaces={[{id:'projects',label:'My Projects',href:'/my-projects'},{id:'home',label:'Home',href:'/'}]}/><div id="project-overview"/>
        <div className={styles.overviewBar}>
          <div>
            <span>Customer workspace</span>
            <strong>Project Overview</strong>
          </div>
          <div className={styles.overviewActions}>
            <Link href="/" className={styles.overviewHome}>Home</Link>
            <div className={styles.liveState} data-record={presentation.closed || Boolean(error)}>{!presentation.closed && !error && <i />} {presentation.closed ? 'Project record' : error ? 'Update interrupted' : 'Updates every 15s'}</div>
          </div>
        </div>

        <header className={styles.projectHero}>
          <div className={styles.heroGrid}>
            <div className={styles.heroCopy}>
              <div data-project-palette className={styles.heroEyebrow}>
                <span><ShieldCheck size={17} /></span>
                {presentation.label}
              </div>
              <h1>{project.title}</h1>
              <p>{project.customerDescription}</p>

              {project.media?.some((item) => item.url) && (
                <figure style={{ margin: '1.25rem 0 0', border: '1px solid rgba(255,255,255,.15)', borderRadius: '1rem', padding: '.75rem', background: 'rgba(0,0,0,.16)' }}>
                  <figcaption style={{ marginBottom: '.6rem', fontSize: '.7rem', fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', opacity: .72 }}>
                    Uploaded reference image
                  </figcaption>
                  {project.media.filter((item) => item.url).map((item) => (
                    <img
                      key={item.path}
                      src={item.url}
                      alt={item.alt || 'Uploaded project reference'}
                      loading="lazy"
                      style={{ display: 'block', width: '100%', maxHeight: '28rem', objectFit: 'contain', borderRadius: '.75rem', background: '#111' }}
                    />
                  ))}
                </figure>
              )}

              <div className={styles.projectMeta}>
                <span>{project.category}</span>
                <span>{project.urgency}</span>
                <span>{project.status.replaceAll('_', ' ')}</span>
                <span><MapPin size={13} /> {project.suburb || project.city || project.locationText}</span>
              </div>

              <div className={styles.heroFoot}>
                <span>Created {formatDate(project.createdAt)}</span>
                {lastUpdated && <span>Updated {lastUpdated.toLocaleTimeString('en-ZA')}</span>}
              </div>
              <button type="button" className={styles.refreshButton} onClick={() => void copyProjectLink()}>
                <Copy size={15} /> Copy my private project link
              </button>
              <small className={styles.copyStatus} role="status">{copyMessage}</small>
            </div>

            <aside
              data-project-palette
              className={`${styles.matchingPanel} ${presentation.matching ? styles.matchingSearching : !presentation.closed && !hasSelection && hasResponses ? styles.matchingReady : ''}`}
              aria-live="polite"
            >
              <div className={styles.customerScene} aria-hidden="true" />
              <div className={styles.matchingOrb}>
                {presentation.matching && <i className={styles.matchingSpinner} aria-hidden="true" />}
                <span>{presentation.closed ? <ShieldCheck size={25} /> : hasResponses || contactsReleased ? <CheckCircle2 size={25} /> : <Users size={25} />}</span>
              </div>
              <p className={styles.matchingKicker}>{presentation.label}</p>
              <strong>{presentation.headline}</strong>
              <p className={styles.matchingCopy}>{presentation.copy}</p>

              {presentation.matching && !error && (
                <>
                  <div className={styles.matchingProgress} aria-hidden="true"><span /></div>
                  <div className={styles.matchingActivity}>
                    <span className={styles.activityDot} /><span className={styles.activityDot} /><span className={styles.activityDot} />
                    <em>Working in the background</em>
                  </div>
                </>
              )}

              {presentation.action === 'connect' && selectedResponse ? (
                <button type="button" onClick={() => setShowReleaseConfirm(true)} className={`${styles.refreshButton} ${styles.reviewResponsesButton}`}>
                  <LockKeyhole size={16} /> Confirm &amp; connect
                </button>
              ) : presentation.action === 'responses' ? (
                <button type="button" onClick={openProviderResponses} className={`${styles.refreshButton} ${styles.reviewResponsesButton}`}>
                  <CheckCircle2 size={16} /> Review {responseCount} response{responseCount === 1 ? '' : 's'}
                </button>
              ) : presentation.action === 'controls' ? (
                <button type="button" onClick={openJobControls} className={styles.refreshButton}><Wrench size={16} /> Manage your project</button>
              ) : !presentation.closed ? (
                <button type="button" onClick={() => void loadFeed()} className={styles.refreshButton}>
                  <RefreshCw size={15} /> Refresh now
                </button>
              ) : null}
            </aside>
          </div>
        </header>

        <CustomerProjectJourney stage={presentation.stage} closed={presentation.closed} next={presentation.next} tone={presentation.tone} />

        {error && (
          <div className={styles.inlineError}>
            <AlertTriangle size={18} /> {error}
          </div>
        )}

        {project.status === 'cancelled' && (
          <div className={styles.inlineError} role="status">
            <AlertTriangle size={18} /> This project has been cancelled. Provider selection and connection are closed.
          </div>
        )}

        <section className={styles.metricsGrid} aria-label="Project matching status">
          <article className={styles.metricCard}>
            <div className={styles.metricTop}><span data-project-palette className={styles.metricIcon}><Users size={19} /></span></div>
            <strong key={`invited-${feed.matching.invitationsSent}`} className={styles.metricValue}>{feed.matching.invitationsSent}</strong>
            <h2>Providers invited</h2>
            <p>Invitations sent to suitable local providers.</p>
          </article>
          <article className={`${styles.metricCard} ${feed.matching.providersReviewing > 0 && presentation.matching ? styles.metricReviewing : ''}`}>
            <div className={styles.metricTop}><span data-project-palette className={styles.metricIcon}><Clock3 size={19} /></span></div>
            <strong key={`reviewing-${feed.matching.providersReviewing}`} className={styles.metricValue}>{feed.matching.providersReviewing}</strong>
            <h2>{presentation.closed ? 'Recorded invitation views' : 'Viewed · awaiting reply'}</h2>
            <p>{presentation.closed ? 'Latest invitation status in this project record.' : 'Providers who opened the invitation and have not yet replied.'}</p>
          </article>
          <article className={`${styles.metricCard} ${styles.metricSuccess} ${hasResponses && !hasSelection && !presentation.closed ? styles.metricResponseReady : ''}`}>
            <div className={styles.metricTop}><span data-project-palette className={styles.metricIcon}><CheckCircle2 size={19} /></span></div>
            <strong key={`responses-${feed.matching.validResponsesReceived}`} className={styles.metricValue}>{feed.matching.validResponsesReceived}</strong>
            <h2>Responses received</h2>
            <p>{presentation.closed || hasSelection ? 'Responses recorded for this project.' : 'Provider options ready for you to compare.'}</p>
          </article>
        </section>

        {selectedResponse && !contactsReleased && !projectClosed && (
          <section data-customer-action="connect" className={`${styles.actionCard} ${styles.actionSelected} ${styles.actionNeedsAttention}`}>
            <div data-project-palette className={styles.actionIcon}><UserRoundCheck size={27} /></div>
            <div className={styles.actionCopy}>
              <span>Provider selected · Next step</span>
              <h2>{selectedName}</h2>
              <p>
                Confirm this provider to exchange contact details. Job-status controls become available immediately after you connect.
              </p>
            </div>
            <button onClick={() => setShowReleaseConfirm(true)} className={`${styles.primaryAction} ${styles.primaryAttention}`}>
              <LockKeyhole size={16} /> Confirm & connect
            </button>
          </section>
        )}

        {contactsReleased && releasedProvider && (
          <>
            <section data-customer-action="connected" className={`${styles.actionCard} ${styles.actionConnected}`}>
              <div data-project-palette className={styles.actionIcon}><CheckCircle2 size={28} /></div>
              <div className={styles.actionCopy}>
                <span>You are connected</span>
                <h2>{releasedProvider.name}</h2>
                <p>Contact details have been released only to you and the selected provider.</p>
                <div className={styles.contactActions}>
                  {releasedProvider.phone && (
                    <a href={`tel:${releasedProvider.phone}`} className={styles.callButton}>
                      <Phone size={17} /> Call {releasedProvider.phone}
                    </a>
                  )}
                  {whatsappHref && (
                    <a href={whatsappHref} target="_blank" rel="noreferrer" className={styles.whatsappButton}>
                      <MessageCircle size={17} /> WhatsApp provider
                    </a>
                  )}
                </div>
                {releasedProvider.email && <small>Email: {releasedProvider.email}</small>}
              </div>
            </section>

            <section className={`${styles.actionCard} ${styles.jobControlsCard}`}>
              <div data-project-palette className={styles.actionIcon}><Wrench size={25} /></div>
              <div className={styles.actionCopy}>
                <span>Manage job status</span>
                <h2>Keep the project record up to date</h2>
                <p>Mark when work starts, confirm completion, cancel the project or report a problem.</p>
              </div>
              <button type="button" onClick={openJobControls} className={styles.primaryAction}>
                <Wrench size={17} /> Manage your project
              </button>
            </section>
          </>
        )}

        <section id="provider-responses" className={styles.responsesSection}>
          <div className={styles.sectionHeading}>
            <div>
              <span>{presentation.closed ? 'Project record' : 'Provider responses'}</span>
              <h2>{presentation.closed ? 'Recorded provider responses' : 'Compare your provider options'}</h2>
              <p>{presentation.closed ? 'Earlier replies remain available for reference. New selections are closed.' : 'Review availability, fees and provider messages before making your choice.'}</p>
            </div>
            <div className={styles.responseTarget}>
              <Clock3 size={15} />
              <span>Response target</span>
              <strong>{formatDate(project.responseTargetAt)}</strong>
            </div>
          </div>

          {feed.responses.length > 0 && !hasSelection && !projectClosed && (
            <div className={styles.responseAlert} role="status">
              <span data-project-palette className={styles.responseAlertIcon}><CheckCircle2 size={18} /></span>
              <div>
                <strong>Provider response received</strong>
                <span>Compare the details below, then select the provider you want to connect with.</span>
              </div>
            </div>
          )}

          {feed.responses.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyVisual}>
                <span><Wrench size={28} /></span>
                <i />
              </div>
              <span>{presentation.label}</span>
              <h3>{presentation.closed ? 'No provider responses recorded' : presentation.headline}</h3>
              <p>{presentation.closed ? 'This project is closed. Its activity history remains available below.' : presentation.copy}</p>
              {presentation.matching && <div className={styles.searchingStatus} aria-hidden="true">
                <span /><span /><span /><em>Searching · contacting · listening for replies</em>
              </div>}
              {presentation.matching && <div className={styles.emptySteps}>
                <span><b>1</b> Request shared</span>
                <span><b>2</b> Providers reviewing</span>
                <span><b>3</b> Responses arrive here</span>
              </div>}
            </div>
          ) : (
            <div className={styles.providerGrid}>
              {feed.responses.map((response, index) => {
                const name = providerName(response.provider);
                const category = providerString(response.provider, 'category');
                const location = providerString(response.provider, 'location');
                const verified = response.provider.verified === true;
                const rating = providerNumber(response.provider, 'rating');
                const selected = response.id === selectedResponseId;
                const showSiteVisitFee = response.responseType === 'site_visit' || response.siteVisitFee !== null;
                const hasEstimate = response.estimateMin !== null || response.estimateMax !== null;

                return (
                  <article key={response.id} className={`${styles.providerCard} ${selected ? styles.providerSelected : ''} ${!projectClosed && !hasSelection && index === 0 ? styles.providerAttention : ''}`}>
                    <div className={styles.providerHeader}>
                      <div>
                        <div className={styles.providerNameRow}>
                          <h3>{name}</h3>
                          {verified && <ShieldCheck size={17} />}
                        </div>
                        <p className={styles.providerCategory}>{category || 'Service provider'}</p>
                        {location && <p className={styles.providerLocation}><MapPin size={12} /> {location}</p>}
                      </div>
                      {rating !== null && rating > 0 ? (
                        <span className={styles.ratingPill}><Star size={12} /> {rating.toFixed(1)}</span>
                      ) : (
                        <span className={styles.newPill}>New provider</span>
                      )}
                    </div>

                    <div className={styles.providerDetailGrid}>
                      <div>
                        <span>Provider response</span>
                        <strong>{responseTypeLabel(response.responseType)}</strong>
                      </div>
                      {showSiteVisitFee && (
                        <div>
                          <span>Site visit fee</span>
                          <strong>
                            {response.siteVisitFee === null
                              ? 'No fee supplied'
                              : formatMoney(response.siteVisitFee, response.estimateCurrency)}
                          </strong>
                        </div>
                      )}
                    </div>

                    {hasEstimate && (
                      <div className={styles.providerInfoPanel}>
                        <span>Estimated job price</span>
                        <strong>
                          {formatMoney(response.estimateMin, response.estimateCurrency)} – {formatMoney(response.estimateMax, response.estimateCurrency)}
                        </strong>
                        <p>Preliminary estimate only. Final price may change after inspection and agreement.</p>
                      </div>
                    )}

                    {response.arrivalWindowStart && (
                      <div className={styles.providerInfoPanel}>
                        <span>Available to arrive</span>
                        <strong>
                          {formatDate(response.arrivalWindowStart)}
                          {response.arrivalWindowEnd ? ` – ${formatDate(response.arrivalWindowEnd)}` : ''}
                        </strong>
                      </div>
                    )}

                    {response.providerMessage && (
                      <div className={styles.providerMessage}>
                        <span>Message from provider</span>
                        <p>“{response.providerMessage}”</p>
                      </div>
                    )}

                    {response.customerClarification ? (
                      <div className={styles.providerMessage} style={{ borderLeftColor: '#55d38b', background: 'rgba(85,211,139,.07)' }}>
                        <span>Your clarification</span>
                        <p>“{response.customerClarification}”</p>
                        <small style={{ display: 'block', marginTop: '.55rem', opacity: .65 }}>Sent privately through Skills Connect Pro. Contact details remain hidden.</small>
                      </div>
                    ) : response.providerMessage && !hasSelection && !projectClosed ? (
                      <div style={{ marginTop: '.85rem', border: '1px solid rgba(85,211,139,.24)', borderRadius: '1rem', padding: '.9rem', background: 'rgba(85,211,139,.045)' }}>
                        <div style={{ display: 'flex', gap: '.55rem', alignItems: 'center', marginBottom: '.55rem' }}>
                          <MessageCircle size={16} color="#55d38b" />
                          <strong style={{ fontSize: '.78rem' }}>Reply with clarification</strong>
                        </div>
                        <p style={{ margin: '0 0 .65rem', fontSize: '.7rem', lineHeight: 1.5, color: '#aaa9a4' }}>
                          Answer this provider without sharing your phone number, email or WhatsApp details. You can send one clarification before selecting a provider.
                        </p>
                        <textarea
                          value={clarificationDrafts[response.id] || ''}
                          maxLength={600}
                          onChange={(event) => setClarificationDrafts((current) => ({ ...current, [response.id]: event.target.value }))}
                          placeholder="For example: There is no fault. I only need a valid 3-phase COC after inspection."
                          style={{ width: '100%', minHeight: '5.5rem', resize: 'vertical', border: '1px solid rgba(255,255,255,.14)', borderRadius: '.8rem', padding: '.75rem', background: '#090909', color: '#fff', font: 'inherit' }}
                        />
                        <button
                          type="button"
                          disabled={sendingClarificationId !== null || !(clarificationDrafts[response.id] || '').trim()}
                          onClick={() => void sendClarification(response.id)}
                          style={{ marginTop: '.6rem', width: '100%', minHeight: '2.9rem', border: 0, borderRadius: '.8rem', background: '#55d38b', color: '#07150d', fontWeight: 900, opacity: sendingClarificationId && sendingClarificationId !== response.id ? .5 : 1 }}
                        >
                          {sendingClarificationId === response.id ? 'Sending…' : 'Send clarification'}
                        </button>
                      </div>
                    ) : null}

                    <button
                      disabled={projectClosed || contactsReleased || selected || selectingResponseId !== null}
                      onClick={() => void selectProvider(response.id)}
                      className={`${styles.selectProviderButton} ${!projectClosed && !hasSelection && index === 0 ? styles.selectProviderAttention : ''}`}
                    >
                      {selectingResponseId === response.id ? <Loader2 className="animate-spin" size={16} /> : selected ? <CheckCircle2 size={16} /> : <UserRoundCheck size={16} />}
                      {projectClosed ? 'Project closed' : selected ? (contactsReleased ? 'Connected' : 'Selected') : contactsReleased ? 'Selection closed' : 'Select provider'}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.activityCard}>
          <button
            type="button"
            onClick={() => setActivityExpanded((expanded) => !expanded)}
            className={styles.activityHeading}
            aria-expanded={activityExpanded}
            style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left', cursor: 'pointer' }}
          >
            <div>
              <span>Project activity</span>
              <h2>Your project journey {activityExpanded ? '▴' : '▾'}</h2>
            </div>
            <small>{feed.timeline.length} update{feed.timeline.length === 1 ? '' : 's'} · {activityExpanded ? 'Tap to collapse' : 'Tap to expand'}</small>
          </button>

          {activityExpanded && (feed.timeline.length > 0 ? (
            <div className={styles.timeline}>
              {feed.timeline.map((event, index) => (
                <div key={event.id} className={styles.timelineItem}>
                  <div className={styles.timelineMarker}>
                    <span>{index + 1}</span>
                  </div>
                  <div>
                    <p>{customerProjectEventLabel(event.eventType)}</p>
                    {event.message && <small>{event.message}</small>}
                    <time>{formatDate(event.createdAt)}</time>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.timelineEmpty}>Project activity will appear here as the request progresses.</div>
          ))}
        </section>
      </div>

      {showReleaseConfirm && selectedResponse && !projectClosed && !contactsReleased && (
        <div className={styles.modalBackdrop}>
          <section className={styles.modalCard}>
            <div className={styles.modalHeader}>
              <div>
                <span>Final confirmation</span>
                <h2>Connect with {selectedName}?</h2>
              </div>
              <button onClick={() => setShowReleaseConfirm(false)} aria-label="Close confirmation"><X size={18} /></button>
            </div>
            <div className={styles.modalBody}>
              Skills Connect Pro will share your name, phone number and project location only with this provider. Their phone and WhatsApp details will then appear on this page. Other provider invitations will be closed, and your job-status controls will become available.
            </div>
            <div className={styles.modalActions}>
              <button onClick={() => setShowReleaseConfirm(false)} className={styles.secondaryModalAction}>Not yet</button>
              <button disabled={releasingContact} onClick={() => void releaseContact()} className={styles.primaryAction}>
                {releasingContact ? <Loader2 className="animate-spin" size={17} /> : <LockKeyhole size={17} />}
                Share & connect
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
