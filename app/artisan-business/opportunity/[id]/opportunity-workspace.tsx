'use client';
import {WorkspaceMenu} from '@/components/WorkspaceMenu';


import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  Clock3,
  Loader2,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { ProviderOpportunity } from '@/services/marketplace/providerResponses';
import type { ProviderResponseType } from '@/types/marketplace';
import {
  ProviderReplyActions,
  ProviderReplyChoice,
  ProviderReplyHeading,
  ProviderReplyReceipt,
  ProviderReplyShortcut,
  providerReplyOptions,
} from '@/components/ProviderReply';
import replyStyles from '@/components/ProviderReply.module.css';
import styles from './opportunity.module.css';

type FormState = {
  responseType: ProviderResponseType;
  siteVisitFee: string;
  estimateMin: string;
  estimateMax: string;
  providerMessage: string;
};

const responseOptions = Object.keys(providerReplyOptions) as ProviderResponseType[];

const INITIAL_FORM: FormState = {
  responseType: 'available_today',
  siteVisitFee: '',
  estimateMin: '',
  estimateMax: '',
  providerMessage: '',
};

function money(value: number | null, currency = 'ZAR') {
  if (value === null || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

function numberOrNull(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function dateLabel(value: string | null) {
  if (!value) return 'Not specified';
  return new Date(value).toLocaleDateString('en-ZA', { dateStyle: 'medium' });
}

async function readJson(response: Response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Request failed.');
  return payload;
}

export function ProviderOpportunityWorkspace({ invitationId }: { invitationId: string }) {
  const [opportunity, setOpportunity] = useState<ProviderOpportunity | null>(null);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [choiceMade, setChoiceMade] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const endpoint = useMemo(
    () => `/api/account/provider-opportunities/${encodeURIComponent(invitationId)}`,
    [invitationId],
  );

  const load = useCallback(async (signal?: AbortSignal) => {
    const payload = await readJson(await fetch(endpoint, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal,
    }));
    return payload.opportunity as ProviderOpportunity;
  }, [endpoint]);

  const syncOpportunity = useCallback((next: ProviderOpportunity) => {
    setError(null);
    setOpportunity(next);
    const reply = next.currentResponse;
    setForm((current) => ({
      ...current,
      responseType: (reply?.responseType as ProviderResponseType) || current.responseType,
      siteVisitFee: reply?.siteVisitFee == null ? current.siteVisitFee : String(reply.siteVisitFee),
      estimateMin: reply?.estimateMin == null ? current.estimateMin : String(reply.estimateMin),
      estimateMax: reply?.estimateMax == null ? current.estimateMax : String(reply.estimateMax),
      providerMessage: reply?.providerMessage || current.providerMessage,
    }));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void load(signal)
      .then((next) => { if (!signal.aborted) syncOpportunity(next); })
      .catch((cause) => { if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load opportunity.'); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [load, syncOpportunity]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await readJson(await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responseType: form.responseType,
          siteVisitFee: numberOrNull(form.siteVisitFee),
          estimateMin: numberOrNull(form.estimateMin),
          estimateMax: numberOrNull(form.estimateMax),
          estimateCurrency: 'ZAR',
          providerMessage: form.providerMessage,
        }),
      }));
      setSuccess(form.responseType === 'declined'
        ? 'Opportunity declined. Your workspace has been updated.'
        : 'The customer can now review your reply in their project.');
      syncOpportunity(await load());
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save response.');
    } finally {
      setSubmitting(false);
    }
  };

  function updateReply(changes: Partial<FormState>) {
    setForm((current) => ({ ...current, ...changes }));
    setError(null);
  }

  if (loading) {
    return (
      <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}>
        <div className={styles.loadingCard}>
          <Loader2 className={styles.spin} size={30} />
          <strong>Opening opportunity…</strong>
        </div>
      </main>
    );
  }

  if (!opportunity) {
    return (
      <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}>
        <section className={styles.errorCard}>
          <BriefcaseBusiness size={28} />
          <h1>Opportunity unavailable</h1>
          <p>{error || 'This opportunity could not be opened from your provider account.'}</p>
          <Link href="/artisan-business">Back to Business Workspace</Link>
        </section>
      </main>
    );
  }

  const project = opportunity.project;
  const showSiteVisit = form.responseType === 'site_visit';
  const showEstimate = form.responseType === 'estimate';

  if (opportunity.customerContact) {
    const contact = opportunity.customerContact;
    const digits = contact.phone.replace(/\D/g, '');
    const whatsapp = digits.startsWith('0') ? `27${digits.slice(1)}` : digits;

    return (
      <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}>
        <div className={styles.shell}><WorkspaceMenu title="Provider opportunity" items={[{id:'business',label:'Business dashboard',href:'/artisan-business'},{id:'availability',label:'Availability & preferences',href:'/artisan-business#provider-availability'},{id:'assistant',label:'Provider AI Assistant',href:'/assistant?intent=provider'}]} workspaces={[{id:'projects',label:'My Projects',href:'/my-projects'},{id:'home',label:'Home',href:'/'}]}/>
          <header className={styles.topbar}>
            <Link href="/artisan-business"><ArrowLeft size={17} /> Business Workspace</Link>
            <span><ShieldCheck size={15} /> Connected project</span>
          </header>

          <section className={styles.connectedHero}>
            <CheckCircle2 size={36} />
            <div>
              <span>CUSTOMER SELECTED YOU</span>
              <h1>You’re connected.</h1>
              <p>{project.title}</p>
            </div>
          </section>

          <div className={styles.twoCol}>
            <section className={styles.panel}>
              <span className={styles.kicker}>CUSTOMER CONTACT</span>
              <h2>{contact.name}</h2>
              <p className={styles.meta}><MapPin size={15} /> {contact.location}</p>
              <div className={styles.contactActions}>
                <a href={`tel:${contact.phone}`}><Phone size={17} /> Call customer</a>
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer"><MessageCircle size={17} /> WhatsApp</a>
              </div>
              {contact.email && <p className={styles.small}>Email: {contact.email}</p>}
            </section>

            <section className={styles.panel}>
              <span className={styles.kicker}>PROJECT BRIEF</span>
              <h2>{project.title}</h2>
              <p>{project.customerDescription}</p>
              <div className={styles.factRow}>
                <span>{project.category}</span><span>{project.urgency}</span><span>{project.serviceArea}</span>
              </div>
            </section>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}>
      <div className={styles.shell}><WorkspaceMenu title="Provider opportunity" items={[{id:'business',label:'Business dashboard',href:'/artisan-business'},{id:'availability',label:'Availability & preferences',href:'/artisan-business#provider-availability'},{id:'assistant',label:'Provider AI Assistant',href:'/assistant?intent=provider'}]} workspaces={[{id:'projects',label:'My Projects',href:'/my-projects'},{id:'home',label:'Home',href:'/'}]}/>
        <header className={styles.topbar}>
          <Link href="/artisan-business"><ArrowLeft size={17} /> Business Workspace</Link>
          <span><BriefcaseBusiness size={15} /> Business mode</span>
        </header>

        <section className={styles.hero}>
          <div>
            <span className={styles.kicker}>CUSTOMER OPPORTUNITY</span>
            <h1>{project.title}</h1>
            <div className={styles.factRow}>
              <span>{project.category}</span>
              <span>{project.urgency}</span>
              <span><MapPin size={12} /> {project.serviceArea}</span>
            </div>
          </div>
          <div className={styles.heroActions}>
            <div className={styles.deadline}>
              <Clock3 size={17} />
              <span>Reply by</span>
              <strong>{dateLabel(opportunity.responseDeadline)}</strong>
            </div>
            {!opportunity.leadAccess.locked && <ProviderReplyShortcut />}
          </div>
        </section>

        {opportunity.leadAccess.locked ? (
          <section className={styles.locked}>
            <LockKeyhole size={30} />
            <div>
              <span className={styles.kicker}>LEAD ACCESS PAUSED</span>
              <h2>Unlock this opportunity to respond.</h2>
              <p>{opportunity.leadAccess.limitMessage || 'Refresh to check your lead balance before purchasing.'}</p>
              <div className={styles.lockActions}>
                <Link href={`/plans?audience=providers&provider=${opportunity.providerId}`}>
                  Compare monthly plans and lead packs <ArrowRight size={16} />
                </Link>
                <button type="button" onClick={() => setForm((current) => ({ ...current, responseType: 'declined' }))}>
                  Decline instead
                </button>
              </div>
            </div>
          </section>
        ) : (
          <div className={styles.workspaceGrid}>
            <section className={styles.brief}>
              <div className={styles.sectionHeading}><Wrench size={18} /><h2>Job brief</h2></div>
              <p className={styles.description}>{project.customerDescription}</p>

              {opportunity.currentResponse?.customerClarification && (
                <div className={styles.clarification}>
                  <MessageCircle size={17} />
                  <div>
                    <strong>Customer clarification</strong>
                    <p>{opportunity.currentResponse.customerClarification}</p>
                  </div>
                </div>
              )}

              <div className={styles.facts}>
                <div><span>Preferred date</span><strong>{dateLabel(project.preferredDate)}</strong></div>
                <div>
                  <span>Customer estimate</span>
                  <strong>
                    {project.estimatedMin === null && project.estimatedMax === null
                      ? 'Not supplied'
                      : `${money(project.estimatedMin, project.estimateCurrency) || '—'} – ${money(project.estimatedMax, project.estimateCurrency) || '—'}`}
                  </strong>
                </div>
              </div>

              {project.aiSummary && (
                <details className={styles.assessment}>
                  <summary>Preliminary assessment</summary>
                  <p>{project.aiSummary}</p>
                </details>
              )}

              {project.media?.some((item) => item.url) && (
                <div className={styles.mediaGrid}>
                  {project.media.filter((item) => item.url).map((item) => (
                    <img key={item.path} src={item.url} alt={item.alt || 'Customer project reference'} loading="lazy" />
                  ))}
                </div>
              )}
            </section>

            {success ? (
              <div id="provider-reply" className={replyStyles.receiptTarget} tabIndex={-1} ref={(node) => { node?.focus(); }}>
                <ProviderReplyReceipt title={form.responseType === 'declined' ? 'Decline sent' : 'Reply sent'} message={success}>
                  <button
                    type="button"
                    className={replyStyles.receiptAction}
                    onClick={() => {
                      setSuccess(null);
                      requestAnimationFrame(() => document.getElementById('provider-reply-heading')?.focus());
                    }}
                  >
                    Edit reply
                  </button>
                </ProviderReplyReceipt>
              </div>
            ) : (
              <form id="provider-reply" tabIndex={-1} className={replyStyles.form} data-provider-reply aria-labelledby="provider-reply-heading" onSubmit={submit}>
                <ProviderReplyHeading
                  state={choiceMade || submitting || opportunity.currentResponse ? 'ready' : 'choose'}
                  updating={Boolean(opportunity.currentResponse)}
                />

                <fieldset className={replyStyles.controls} disabled={submitting}>
                  <div className={replyStyles.choices} role="group" aria-label="Choose your reply">
                    {responseOptions.map((value) => (
                      <ProviderReplyChoice
                        key={value}
                        value={value}
                        selected={form.responseType === value}
                        onChoose={(responseType) => {
                          updateReply({ responseType });
                          setChoiceMade(true);
                        }}
                      />
                    ))}
                  </div>

                  {showSiteVisit && (
                    <label className={replyStyles.field}>
                      <span className={replyStyles.fieldLabel}>Site visit fee (optional)</span>
                      <input inputMode="decimal" value={form.siteVisitFee} onChange={(event) => updateReply({ siteVisitFee: event.target.value })} placeholder="Amount (R)" />
                    </label>
                  )}

                  {showEstimate && (
                    <div className={replyStyles.priceGrid}>
                      <label className={replyStyles.field}>
                        <span className={replyStyles.fieldLabel}>Estimate from (R)</span>
                        <input inputMode="decimal" value={form.estimateMin} onChange={(event) => updateReply({ estimateMin: event.target.value })} placeholder="Minimum (R)" />
                      </label>
                      <label className={replyStyles.field}>
                        <span className={replyStyles.fieldLabel}>Estimate to (R)</span>
                        <input inputMode="decimal" value={form.estimateMax} onChange={(event) => updateReply({ estimateMax: event.target.value })} placeholder="Maximum (R)" />
                      </label>
                    </div>
                  )}

                  <label className={replyStyles.field}>
                    <span className={replyStyles.fieldLabel}>{form.responseType === 'need_information' ? 'Your question' : 'Message to customer (optional)'}</span>
                    <textarea
                      value={form.providerMessage}
                      onChange={(event) => updateReply({ providerMessage: event.target.value })}
                      maxLength={1200}
                      placeholder={form.responseType === 'need_information' ? 'What should the customer clarify?' : 'Add timing, scope or pricing context'}
                    />
                  </label>
                </fieldset>

                {error && <p className={replyStyles.problem} role="alert">{error} <button type="button" onClick={()=>void load().then(syncOpportunity).catch(()=>{})}>Refresh lead access</button></p>}
                <ProviderReplyActions
                  value={form.responseType}
                  suggested={!choiceMade && !opportunity.currentResponse}
                  submitting={submitting}
                  updating={Boolean(opportunity.currentResponse)}
                />
              </form>
            )}
          </div>
        )}

        {opportunity.leadAccess.locked && form.responseType === 'declined' && (
          <form className={styles.declineOnly} onSubmit={submit}>
            <p>You can always decline without using paid lead access.</p>
            {error && <p className={styles.error}>{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}
            <button className={styles.submit} disabled={submitting}>
              {submitting ? <Loader2 className={styles.spin} size={18} /> : <ArrowRight size={18} />}
              Confirm decline
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
