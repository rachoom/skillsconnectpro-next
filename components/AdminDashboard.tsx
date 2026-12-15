import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CustomerOutcomesPanel } from './CustomerOutcomesPanel';
import { WhatsAppHealthPanel } from './WhatsAppHealthPanel';
import { MarketplaceCommandPanel } from './MarketplaceCommandPanel';
import { CheckCircle2, ChevronDown, FileText, Search, Send, UserCheck, UserX } from 'lucide-react';

interface Application {
  id: number;
  created_at: string;
  first_name: string;
  last_name: string;
  trade: string;
  location: string;
  phone: string;
  bio: string;
  institution?: string;
  referral_source?: string;
  images?: string[] | null;
  proof_of_work?: string[] | null;
  portfolio_images?: string[] | null;
  status: string;
  needsRecovery?: boolean;
}

interface Provider {
  id: number;
  first_name: string | null;
  last_name: string | null;
  name?: string | null;
  category: string | null;
  phone: string | null;
  location: string | null;
  is_claimed: boolean | null;
  approval_status: string | null;
  status: string | null;
  verified: boolean | null;
  created_at: string | null;
}

interface ClaimInvite {
  id: string;
  artisan_id: number;
  application_id: number | null;
  status: string;
  sent_at: string | null;
  claimed_at: string | null;
  expires_at: string | null;
  created_at: string;
}

interface Suggestion {
  id: number;
  created_at: string;
  suggestion_text: string;
  contact_number?: string;
}

interface Review {
  id: number;
  created_at: string;
  reviewer_name: string;
  rating: number;
  comment: string;
  artisan_id: number;
  status: string;
}

interface AdminDashboardProps {
  onBack: () => void;
}

function providerName(provider: Provider) {
  const explicit = (provider.name || '').trim();
  const combined = `${provider.first_name || ''} ${provider.last_name || ''}`.trim();
  return explicit || combined || `Provider #${provider.id}`;
}

function ProfileEditorLink({ reference, published = false }: { reference: string | number; published?: boolean }) {
  return (
    <Link href={`/admin-dashboard/profile/${reference}`} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-amber-300/35 bg-amber-300/10 px-4 py-3 text-center text-sm font-bold text-amber-200 hover:bg-amber-300/20">
      <UserCheck aria-hidden="true" className="h-4 w-4 shrink-0" />
      {published ? 'Edit profile' : 'Approve & edit profile'}
    </Link>
  );
}

function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('27')) return digits;
  if (digits.startsWith('0')) return `27${digits.slice(1)}`;
  return digits;
}

function ApplicationReview({ app, children }: { app: Application; children?: React.ReactNode }) {
  const photos = Array.from(new Set([app.images, app.proof_of_work, app.portfolio_images].flatMap(images =>
    Array.isArray(images) ? images.filter(url => typeof url === 'string' && /^https:\/\//i.test(url)) : [],
  )));
  const fields = [
    ['Business / applicant name', `${app.first_name || ''} ${app.last_name || ''}`.trim()],
    ['Trade', app.trade],
    ['Service area', app.location],
    ['Phone / WhatsApp', app.phone],
    ['Submitted', new Date(app.created_at).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' })],
    ...(app.institution ? [['Institution', app.institution]] : []),
    ...(app.referral_source ? [['Referral source', app.referral_source]] : []),
  ];

  return (
    <details className="group mt-5">
      <summary className="flex min-h-11 w-full cursor-pointer list-none items-center justify-center gap-2 rounded-xl border border-amber-300/35 bg-amber-300/10 px-4 py-3 text-sm font-bold text-amber-200 hover:bg-amber-300/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 sm:w-fit [&::-webkit-details-marker]:hidden">
        <FileText aria-hidden="true" className="h-4 w-4" /> View application
        <ChevronDown aria-hidden="true" className="h-4 w-4 group-open:rotate-180" />
      </summary>
      <div className="mt-3 space-y-4 rounded-xl border border-white/10 bg-black/25 p-4">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-zinc-400">{label}</dt>
              <dd className="mt-1 break-words">{value || 'Not supplied'}</dd>
            </div>
          ))}
        </dl>
        {app.bio ? <p className="whitespace-pre-wrap break-words text-sm text-zinc-300">{app.bio}</p> : null}
        {photos.length ? (
          <ul aria-label="Submitted photos" className="flex flex-wrap gap-3 text-sm">
            {photos.map((url, index) => (
              <li key={url}><a className="text-amber-200 underline" href={url} target="_blank" rel="noopener noreferrer">View submitted photo {index + 1}</a></li>
            ))}
          </ul>
        ) : <p className="text-sm text-zinc-400">No photos were saved with this application.</p>}
        {children}
      </div>
    </details>
  );
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onBack }) => {
  const [section, setSection] = useState<'command' | 'providers' | 'outcomes' | 'whatsapp'>('providers');
  useEffect(()=>{if(new URLSearchParams(window.location.search).get('section')==='command')setSection('command');},[]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [applicationsAwaitingConsent, setApplicationsAwaitingConsent] = useState<Application[]>([]);
  const [preparedWhatsAppLinks, setPreparedWhatsAppLinks] = useState<Record<number, string>>({});
  const [awaitingClaims, setAwaitingClaims] = useState<Provider[]>([]);
  const [finalApprovals, setFinalApprovals] = useState<Provider[]>([]);
  const [providerDirectory, setProviderDirectory] = useState<Provider[]>([]);
  const [claimInvites, setClaimInvites] = useState<ClaimInvite[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [legacyOpen, setLegacyOpen] = useState(false);
  const [error, setError] = useState('');
  const [assistedOpen, setAssistedOpen] = useState(false);
  const [assistedSavedId, setAssistedSavedId] = useState<number | null>(null);
  const [assistedIntake, setAssistedIntake] = useState({ name: '', phone: '', trade: '', location: '', bio: '' });

  const fetchData = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/provider-admin/dashboard', { cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) window.location.assign('/admin-dashboard');
        throw new Error(payload.error || 'Unable to load admin data.');
      }
      setApplications(payload.applications || []);
      setApplicationsAwaitingConsent(payload.applicationsAwaitingConsent || []);
      setAwaitingClaims(payload.awaitingClaims || []);
      setFinalApprovals(payload.finalApprovals || []);
      setProviderDirectory(payload.providerDirectory || []);
      setClaimInvites(payload.claimInvites || []);
      setSuggestions(payload.suggestions || []);
      setReviews(payload.reviews || []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  };

  const dashboardAction = async (action: string, body: Record<string, unknown> = {}) => {
    const response = await fetch('/api/provider-admin/dashboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...body }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) window.location.assign('/admin-dashboard');
      throw new Error(payload.error || 'Admin action failed.');
    }
    return payload;
  };

  useEffect(() => {
    void fetchData();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('assisted') !== '1') return;
    setAssistedOpen(true);
    setAssistedIntake({
      name: params.get('name')?.slice(0, 120) || '',
      phone: params.get('phone')?.slice(0, 40) || '',
      trade: params.get('trade')?.slice(0, 600) || '',
      location: params.get('location')?.slice(0, 250) || '',
      bio: params.get('bio')?.slice(0, 2000) || '',
    });
  }, []);

  const inviteByArtisan = useMemo(() => {
    const map = new Map<number, ClaimInvite>();
    for (const invite of claimInvites) {
      if (!map.has(invite.artisan_id)) map.set(invite.artisan_id, invite);
    }
    return map;
  }, [claimInvites]);

  const applicationByArtisan = useMemo(() => {
    const byId = new Map(applicationsAwaitingConsent.map(app => [app.id, app]));
    const byArtisan = new Map<number, Application>();
    for (const invite of claimInvites) {
      const app = invite.application_id == null ? undefined : byId.get(invite.application_id);
      if (app && !byArtisan.has(invite.artisan_id)) byArtisan.set(invite.artisan_id, app);
    }
    return byArtisan;
  }, [applicationsAwaitingConsent, claimInvites]);

  const applicationCountByPhone = useMemo(() => {
    const counts = new Map<string, number>();
    const seenIds = new Set<number>();
    for (const app of [...applications, ...applicationsAwaitingConsent]) {
      if (seenIds.has(app.id)) continue;
      seenIds.add(app.id);
      const phone = whatsappNumber(app.phone || '');
      if (phone) counts.set(phone, (counts.get(phone) || 0) + 1);
    }
    return counts;
  }, [applications, applicationsAwaitingConsent]);

  const consentWhatsAppUrl = (name: string, phone: string, token: string, fromApplication = false) => {
    const claimLink = `${window.location.origin}/?claim=${encodeURIComponent(token)}`;
    const message = [
      fromApplication
        ? `Hi ${name}, thanks for applying to Skills Connect Pro. We've reviewed your application and prepared a draft profile for you to check.`
        : `Hi ${name}, SkillsConnect Pro has prepared a basic professional profile for your business.`,
      '',
      'SkillsConnect Pro helps local customers find trusted service providers in their area.',
      '',
      'Before we publish anything, please review the profile and confirm that you consent to your business/contact information being listed on SkillsConnect Pro. You can also add a profile photo or proof-of-work images.',
      '',
      `Review and confirm your profile here: ${claimLink}`,
      '',
      'Nothing will be published until you confirm and SkillsConnect Pro completes a final review.',
      `Website: ${window.location.origin}`,
    ].join('\n');

    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  };

  const prepareApplicationConsent = async (app: Application) => {
    const phone = whatsappNumber(app.phone || '');
    if (!phone) return;
    setProcessing(`app-${app.id}`);
    try {
      const payload = await dashboardAction('prepare_application_claim', { id: app.id });
      const name = app.first_name || app.last_name || 'there';
      const url = consentWhatsAppUrl(name, phone, payload.token, true);
      setPreparedWhatsAppLinks(previous => ({ ...previous, [app.id]: url }));
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Unable to create consent invitation.');
    } finally {
      setProcessing(null);
    }
  };

  const createAssistedApplication = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProcessing('create-assisted');
    setAssistedSavedId(null);
    try {
      const payload = await dashboardAction('create_assisted_application', assistedIntake);
      setAssistedSavedId(payload.application.id);
      await fetchData();
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Unable to save this application.');
    } finally {
      setProcessing(null);
    }
  };

  const recoverInterruptedApplication = async (app: Application) => {
    setProcessing(`recover-${app.id}`);
    try {
      await dashboardAction('recover_orphan_application', { id: app.id });
      await fetchData();
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Unable to restore this application.');
    } finally {
      setProcessing(null);
    }
  };

  const sendProviderConsent = async (provider: Provider) => {
    const phone = whatsappNumber(provider.phone || '');
    if (!phone) {
      alert('No usable phone number is available for this provider.');
      return;
    }
    setProcessing(`provider-${provider.id}`);
    try {
      const payload = await dashboardAction('create_claim_invite', { artisanId: provider.id });
      const name = provider.first_name || providerName(provider);
      window.open(consentWhatsAppUrl(name, phone, payload.token, Boolean(payload.invite?.application_id)), '_blank', 'noopener,noreferrer');
      await fetchData();
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Unable to create consent invitation.');
    } finally {
      setProcessing(null);
    }
  };

  const finalApprove = async (provider: Provider) => {
    if (!confirm(`Publish ${providerName(provider)} on the live SkillsConnect Pro directory?`)) return;
    setProcessing(`approve-${provider.id}`);
    try {
      await dashboardAction('final_approve_claim', { artisanId: provider.id });
      await fetchData();
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Unable to approve provider.');
    } finally {
      setProcessing(null);
    }
  };

  const rejectClaim = async (provider: Provider) => {
    if (!confirm(`Reject ${providerName(provider)} at final review?`)) return;
    setProcessing(`reject-${provider.id}`);
    try {
      await dashboardAction('reject_claim', { artisanId: provider.id });
      await fetchData();
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Unable to reject provider.');
    } finally {
      setProcessing(null);
    }
  };

  const rejectApplication = async (id: number) => {
    if (!confirm('Reject this application?')) return;
    try {
      await dashboardAction('reject_application', { id });
      await fetchData();
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Unable to reject application.');
    }
  };

  const filteredProviders = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return [];
    return providerDirectory.filter(provider => {
      const haystack = [
        providerName(provider),
        provider.category,
        provider.phone,
        provider.location,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(query);
    }).slice(0, 20);
  }, [providerDirectory, search]);

  const legacyUnclaimedCount = useMemo(
    () => providerDirectory.filter(provider =>
      !provider.is_claimed
      && provider.approval_status !== 'awaiting_claim'
      && provider.approval_status !== 'claimed_pending_approval'
    ).length,
    [providerDirectory],
  );

  const approveReview = async (id: number) => {
    await dashboardAction('approve_review', { id });
    await fetchData();
  };

  const deleteReview = async (id: number) => {
    if (!confirm('Delete this review permanently?')) return;
    await dashboardAction('delete_review', { id });
    await fetchData();
  };

  const deleteSuggestion = async (id: number) => {
    if (!confirm('Delete this message?')) return;
    await dashboardAction('delete_suggestion', { id });
    await fetchData();
  };

  return (
    <div className="min-h-screen bg-zinc-950 p-6 text-white md:p-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-10 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div>
            <button onClick={onBack} className="mb-4 text-xs font-bold uppercase tracking-widest text-zinc-500 hover:text-amber-300">← Back to Home</button>
            <h1 className="text-4xl font-black">Admin <span className="text-amber-300">Dashboard</span></h1>
            <p className="mt-2 text-zinc-400">Provider management, customer outcomes and network moderation.</p>
            <a href="/business/admin" className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-amber-400/50 px-4 text-sm font-bold text-amber-200">Commercial Command Centre →</a>
          </div>
          <button onClick={() => void fetchData()} className="rounded-xl bg-zinc-800 px-6 py-3 text-xs font-black uppercase tracking-wider hover:bg-zinc-700">Refresh data</button>
        </header>

        <nav aria-label="Admin dashboard sections" className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button type="button" aria-pressed={section === 'command'} onClick={() => setSection('command')} className={`min-h-14 rounded-xl border p-3 text-sm font-bold ${section === 'command' ? 'border-amber-400 bg-amber-400 text-black' : 'border-white/15 bg-zinc-900 text-white'}`}>Command Centre</button>
          <button type="button" aria-pressed={section === 'providers'} onClick={() => setSection('providers')} className={`min-h-14 rounded-xl border p-3 text-sm font-bold ${section === 'providers' ? 'border-amber-400 bg-amber-400 text-black' : 'border-white/15 bg-zinc-900 text-white'}`}>Provider Management</button>
          <button type="button" aria-pressed={section === 'outcomes'} onClick={() => setSection('outcomes')} className={`min-h-14 rounded-xl border p-3 text-sm font-bold ${section === 'outcomes' ? 'border-amber-400 bg-amber-400 text-black' : 'border-white/15 bg-zinc-900 text-white'}`}>Customer Outcomes</button>
          <button type="button" aria-pressed={section === 'whatsapp'} onClick={() => setSection('whatsapp')} className={`min-h-14 rounded-xl border p-3 text-sm font-bold ${section === 'whatsapp' ? 'border-amber-400 bg-amber-400 text-black' : 'border-white/15 bg-zinc-900 text-white'}`}>WhatsApp Health</button>
        </nav>
        {section === 'command' ? <MarketplaceCommandPanel /> : section === 'whatsapp' ? <WhatsAppHealthPanel /> : section === 'outcomes' ? (
          <section className="rounded-2xl border border-white/10 bg-zinc-900/50 p-4 md:p-6">
            <CustomerOutcomesPanel />
          </section>
        ) : <>
        {error ? <div className="mb-8 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</div> : null}

        <section className="mb-10 grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-zinc-900 p-5">
            <div className="text-[10px] font-black uppercase tracking-widest text-zinc-500">New applications</div>
            <div className="mt-2 text-3xl font-black">{applications.length}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-zinc-900 p-5">
            <div className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Awaiting provider consent</div>
            <div className="mt-2 text-3xl font-black text-teal-300">{awaitingClaims.length}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-zinc-900 p-5">
            <div className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Ready for final approval</div>
            <div className="mt-2 text-3xl font-black text-amber-300">{finalApprovals.length}</div>
          </div>
        </section>

        <section className="mb-8 rounded-2xl border border-amber-300/20 bg-zinc-900/80 p-5 md:p-6" aria-label="Admin-assisted provider registration">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-amber-200">Add an assisted provider application</h2>
              <p className="mt-1 text-sm text-zinc-400">For providers who send their details through WhatsApp. Saves to the admin review queue, not the public directory.</p>
            </div>
            <button type="button" onClick={() => setAssistedOpen(current => !current)} aria-expanded={assistedOpen}
              className="min-h-11 rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-2 text-sm font-bold text-amber-100 hover:bg-amber-300/20">
              {assistedOpen ? 'Hide form' : '+ Add provider'}
            </button>
          </div>
          {assistedOpen ? (
            <form onSubmit={(event) => void createAssistedApplication(event)} className="mt-5 space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                {([
                  ['name', 'Business name'],
                  ['phone', 'WhatsApp / phone'],
                  ['trade', 'Services / trades (include every service)'],
                  ['location', 'Service areas'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="block text-sm font-semibold text-zinc-200">
                    <span>{label}</span>
                    <input type={key === 'phone' ? 'tel' : 'text'} required
                      maxLength={key === 'trade' ? 600 : key === 'location' ? 250 : key === 'name' ? 120 : 40}
                      value={assistedIntake[key]}
                      onChange={event => setAssistedIntake(current => ({ ...current, [key]: event.target.value }))}
                      className="mt-2 block min-h-11 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-white outline-offset-2 outline-amber-300 focus:border-amber-300" />
                  </label>
                ))}
              </div>
              <label className="block text-sm font-semibold text-zinc-200">
                <span>Profile description / experience (optional)</span>
                <textarea rows={3} maxLength={2000} value={assistedIntake.bio}
                  onChange={event => setAssistedIntake(current => ({ ...current, bio: event.target.value }))}
                  className="mt-2 block w-full rounded-xl border border-white/15 bg-black/40 px-3 py-3 text-white outline-offset-2 outline-amber-300 focus:border-amber-300" />
              </label>
              <p className="text-xs text-zinc-400">Confirm the provider has asked to be registered. Photos and final approval can be completed in the editor after saving.</p>
              <button type="submit" disabled={processing !== null}
                className="min-h-12 w-full rounded-xl bg-amber-400 px-5 py-3 font-black text-black hover:bg-amber-300 disabled:opacity-50 sm:w-auto">
                {processing === 'create-assisted' ? 'Saving application…' : 'Save to New Applications'}
              </button>
              {assistedSavedId != null ? (
                <div role="status" className="rounded-xl border border-teal-400/30 bg-teal-500/10 p-4 text-sm text-teal-100">
                  Saved application #{assistedSavedId}. It now appears in New Applications below.
                  <div className="mt-3"><ProfileEditorLink reference={`application-${assistedSavedId}`} /></div>
                </div>
              ) : null}
            </form>
          ) : null}
        </section>

        <section className="mb-14">
          <div className="mb-5">
            <h2 className="text-2xl font-black">1. New Applications</h2>
            <p className="mt-1 text-sm text-zinc-400">Review new submissions and interrupted registrations, then complete onboarding or invite the provider to confirm their details.</p>
          </div>
          {loading ? <div className="rounded-2xl bg-zinc-900 p-8 text-zinc-500">Loading…</div> : applications.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-zinc-900/40 p-8 text-sm text-zinc-500">No new applications waiting.</div>
          ) : (
            <div className="space-y-4">
              {applications.map(app => {
                const phone = whatsappNumber(app.phone || '');
                const preparedLink = preparedWhatsAppLinks[app.id];
                return (
                  <div key={app.id} className="rounded-2xl border border-white/10 bg-zinc-900 p-6">
                    <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">{app.trade}</div>
                    <h3 className="mt-2 text-2xl font-black">{app.first_name} {app.last_name}</h3>
                    <p className="mt-2 text-sm text-zinc-400">📍 {app.location || 'Location not supplied'} &nbsp; 📞 {app.phone}</p>
                    <ApplicationReview app={app}>
                      {(applicationCountByPhone.get(phone) || 0) > 1 ? (
                        <p className="text-sm text-amber-200">Another application uses this phone number. Check both submissions before proceeding.</p>
                      ) : null}
                      {app.needsRecovery ? (
                        <div className="space-y-3 border-t border-amber-400/20 pt-4">
                          <p role="status" className="text-sm text-amber-200">
                            This registration was interrupted before the provider profile or consent invitation was created.
                            Restore it to the normal application queue to finish onboarding.
                          </p>
                          <button
                            type="button"
                            onClick={() => void recoverInterruptedApplication(app)}
                            disabled={processing !== null}
                            className="min-h-11 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-3 text-sm font-bold text-amber-100 hover:bg-amber-400/25 disabled:opacity-50"
                          >
                            {processing === `recover-${app.id}` ? 'Restoring…' : 'Restore application to review'}
                          </button>
                        </div>
                      ) : preparedLink ? (
                        <div className="space-y-3 border-t border-white/10 pt-4">
                          <p role="status" className="text-sm text-zinc-300">Draft profile and invite are ready. Send the message from WhatsApp when you’re ready.</p>
                          <a href={preparedLink} target="_blank" rel="noopener noreferrer" onClick={() => void fetchData()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold hover:bg-teal-600">
                            <Send aria-hidden="true" className="h-4 w-4" /> Open WhatsApp draft
                          </a>
                        </div>
                      ) : (
                        <div className="space-y-3 border-t border-white/10 pt-4">
                          <p className="text-sm text-zinc-400">Prepare a draft profile for the applicant to review and confirm before final approval.</p>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <button type="button" onClick={() => void prepareApplicationConsent(app)} disabled={processing !== null || !phone} className="min-h-11 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold hover:bg-teal-600 disabled:opacity-50">
                              {processing === `app-${app.id}` ? 'Preparing…' : 'Prepare consent invite'}
                            </button>
                            <button type="button" onClick={() => void rejectApplication(app.id)} disabled={processing !== null} className="min-h-11 rounded-xl border border-white/15 px-4 py-3 text-sm font-bold text-zinc-300 hover:text-red-300 disabled:opacity-50">Reject application</button>
                          </div>
                        </div>
                      )}
                        {!app.needsRecovery && <ProfileEditorLink reference={`application-${app.id}`} />}
                    </ApplicationReview>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="mb-14">
          <div className="mb-5">
            <h2 className="text-2xl font-black">2. Awaiting Provider Consent</h2>
            <p className="mt-1 text-sm text-zinc-500">Only providers actively placed into the consent workflow appear here.</p>
          </div>
          {awaitingClaims.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-zinc-900/40 p-8 text-sm text-zinc-500">No active consent invitations.</div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {awaitingClaims.map(provider => {
                const invite = inviteByArtisan.get(provider.id);
                const app = applicationByArtisan.get(provider.id);
                return (
                  <div key={provider.id} className="rounded-2xl border border-teal-400/15 bg-zinc-900 p-5">
                    <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-teal-300"><UserX className="h-4 w-4" /> Awaiting consent</div>
                    <h3 className="mt-3 text-xl font-black">{providerName(provider)}</h3>
                    <p className="mt-1 text-xs text-amber-300">{provider.category || 'Local professional'}</p>
                    <p className="mt-3 text-sm text-zinc-500">📞 {provider.phone || 'No phone'} · 📍 {provider.location || 'No location'}</p>
                    <p className="mt-3 text-[11px] text-zinc-600">
                      {invite?.sent_at ? `Invite last prepared ${new Date(invite.sent_at).toLocaleString()}` : 'No invite has been prepared yet.'}
                    </p>
                    {app ? <ApplicationReview app={app} /> : null}
                    <div className="mt-4"><ProfileEditorLink reference={provider.id} /></div>
                    <button
                      onClick={() => void sendProviderConsent(provider)}
                      disabled={processing !== null}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-teal-400/30 bg-teal-500/10 px-4 py-3 text-xs font-black uppercase tracking-wider text-teal-300 hover:bg-teal-500/20 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" /> {processing === `provider-${provider.id}` ? 'Preparing…' : invite ? 'Resend / refresh consent link' : 'Send consent link'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="mb-14">
          <div className="mb-5">
            <h2 className="text-2xl font-black">3. Final Admin Approval</h2>
            <p className="mt-1 text-sm text-zinc-500">These providers have confirmed ownership/consent. Your approval is what makes them live and verified.</p>
          </div>
          {finalApprovals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-zinc-900/40 p-8 text-sm text-zinc-500">No confirmed profiles are waiting for final approval.</div>
          ) : (
            <div className="space-y-4">
              {finalApprovals.map(provider => (
                <div key={provider.id} className="rounded-2xl border border-amber-300/20 bg-zinc-900 p-6">
                  <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Provider consent received</div>
                      <h3 className="mt-3 text-2xl font-black">{providerName(provider)}</h3>
                      <p className="mt-2 text-sm text-zinc-400">{provider.category || 'Local professional'} · {provider.location || 'Local area'} · {provider.phone || 'No phone'}</p>
                    </div>
                    <div className="flex min-w-48 flex-col gap-2">
                      <ProfileEditorLink reference={provider.id} />
                      <button onClick={() => void finalApprove(provider)} disabled={processing !== null} className="flex items-center justify-center gap-2 rounded-xl bg-green-600 px-5 py-3 text-xs font-black uppercase tracking-wider disabled:opacity-50">
                        <UserCheck className="h-4 w-4" /> Approve & publish
                      </button>
                      <button onClick={() => void rejectClaim(provider)} disabled={processing !== null} className="rounded-xl border border-white/10 px-5 py-3 text-xs font-black uppercase tracking-wider text-zinc-500 hover:text-red-300">Reject</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mb-14 rounded-3xl border border-white/10 bg-zinc-900/60 p-6">
          <div className="flex items-start gap-3">
            <Search className="mt-1 h-5 w-5 text-amber-300" />
            <div className="flex-1">
              <h2 className="text-2xl font-black">Find a Specific Provider</h2>
              <p className="mt-1 text-sm text-zinc-500">Search by business name, trade, phone or area to manage a provider profile.</p>
              <input
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search provider, trade, phone or area…"
                className="mt-5 min-h-12 w-full rounded-xl border border-white/10 bg-black/60 px-4 text-sm outline-none focus:border-amber-300/50"
              />
            </div>
          </div>

          {search.trim() ? (
            <div className="mt-5 space-y-2">
              {filteredProviders.length === 0 ? <p className="py-4 text-sm text-zinc-600">No matching providers found.</p> : filteredProviders.map(provider => {
                const fullyApproved = provider.approval_status === 'approved' && provider.status === 'active';
                const canEdit = fullyApproved || (provider.status === 'draft' && ['awaiting_claim', 'claimed_pending_approval', 'pending'].includes(provider.approval_status || 'pending'));
                return (
                  <div key={provider.id} className="flex flex-col gap-3 rounded-xl border border-white/5 bg-black/30 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="font-bold">{providerName(provider)}</div>
                      <div className="mt-1 text-xs text-zinc-500">{provider.category || 'Local professional'} · {provider.phone || 'No phone'} · {provider.location || 'No location'}</div>
                      <div className="mt-2 text-[9px] font-black uppercase tracking-wider text-zinc-600">{provider.approval_status || 'No approval status'} · {provider.is_claimed ? 'Claimed' : 'Unclaimed'}</div>
                    </div>
                    <div className="flex flex-col gap-2 sm:items-end">
                    {canEdit && <ProfileEditorLink reference={provider.id} published={fullyApproved} />}
                    {!fullyApproved && <button
                      onClick={() => void sendProviderConsent(provider)}
                      disabled={processing !== null || !provider.phone}
                      className="rounded-lg border border-teal-400/25 px-4 py-2.5 text-[10px] font-black uppercase tracking-wider text-teal-300 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      Send claim invite
                    </button>}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          <button type="button" onClick={() => setLegacyOpen(open => !open)} className="mt-6 flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-zinc-600 hover:text-zinc-400">
            Legacy unclaimed pool: {legacyUnclaimedCount} profiles <ChevronDown className={`h-4 w-4 transition ${legacyOpen ? 'rotate-180' : ''}`} />
          </button>
          {legacyOpen ? (
            <p className="mt-3 text-xs leading-6 text-zinc-600">
              These older records are preserved for lookup but are no longer dumped into the working consent queue. Search above whenever you want to contact a specific one.
            </p>
          ) : null}
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-zinc-900/50 p-6">
            <h2 className="text-xl font-black">Pending Reviews <span className="ml-2 text-sm text-amber-300">{reviews.length}</span></h2>
            <div className="mt-5 space-y-3">
              {reviews.length === 0 ? <p className="text-sm text-zinc-600">No reviews awaiting moderation.</p> : reviews.map(review => (
                <div key={review.id} className="rounded-xl bg-black/30 p-4">
                  <div className="font-bold">{review.reviewer_name} <span className="text-amber-300">{'★'.repeat(review.rating)}</span></div>
                  <p className="mt-2 text-sm text-zinc-400">{review.comment}</p>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => void approveReview(review.id)} className="rounded-lg bg-green-600 px-3 py-2 text-[10px] font-black uppercase">Approve</button>
                    <button onClick={() => void deleteReview(review.id)} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] font-black uppercase text-zinc-500">Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-zinc-900/50 p-6">
            <h2 className="text-xl font-black">Service Suggestions <span className="ml-2 text-sm text-amber-300">{suggestions.length}</span></h2>
            <div className="mt-5 space-y-3">
              {suggestions.length === 0 ? <p className="text-sm text-zinc-600">No suggestions in the inbox.</p> : suggestions.map(item => (
                <div key={item.id} className="rounded-xl bg-black/30 p-4">
                  <p className="text-sm text-zinc-300">{item.suggestion_text}</p>
                  <div className="mt-3 flex items-center justify-between text-xs text-zinc-600">
                    <span>{item.contact_number || 'No contact number'}</span>
                    <button onClick={() => void deleteSuggestion(item.id)} className="font-black uppercase hover:text-red-300">Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
        </>}
      </div>
    </div>
  );
};
