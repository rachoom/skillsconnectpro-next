'use client';
import { planRand } from '@/services/planPrices.mjs';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Loader2,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { ProviderReplyShortcut } from '@/components/ProviderReply';
import { ProviderAvailabilityControl } from '@/components/ProviderAvailabilityControl';
import type { ProviderResponseType } from '@/types/marketplace';
import { OpportunityResponseForm, type ProviderReplyPayload } from './opportunity-response-form';
import polish from './provider-opportunity-polish.module.css';

type Opportunity = {
  invitationId: string;
  providerId: number;
  status: string;
  responseDeadline: string | null;
  leadAccess: {
    freeLeadLimit: number;
    freeLeadsUsed: number;
    freeLeadsRemaining: number;
    hasPaidAccess: boolean;
    locked: boolean;
    limitMessage?: string | null;
    limitReason?: string | null;
    activePlan: { code: string; type: 'subscription' | 'lead_pack'; remaining?: number } | null;
  };
  providerSnapshot: Record<string, unknown>;
  customerContact: {
    name: string;
    phone: string;
    email: string | null;
    location: string;
    suburb: string | null;
    city: string | null;
  } | null;
  currentResponse: {
    responseType: ProviderResponseType;
    providerMessage: string | null;
    customerClarification: string | null;
    customerClarificationAt: string | null;
  } | null;
  project: {
    id: string;
    title: string;
    customerDescription: string;
    aiSummary: string | null;
    likelyIssue: string | null;
    category: string;
    urgency: string;
    serviceLevel: string;
    serviceArea: string;
    preferredDate: string | null;
    estimatedMin: number | null;
    estimatedMax: number | null;
    estimateCurrency: string;
    safetyNotes: string[];
    materials: unknown[];
    professionalInspectionRequired: boolean;
    media: Array<{ path: string; url?: string; type: string; alt?: string; createdAt?: string }>;
  };
};

async function readJson(response: Response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Unable to process this opportunity.');
  return payload;
}

function formatMoney(value: number | null, currency: string): string {
  if (value === null) return 'Not supplied';
  return new Intl.NumberFormat('en-ZA', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
}

function formatDate(value: string | null): string {
  if (!value) return 'Not specified';
  return new Date(value).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' });
}

function whatsappNumber(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.startsWith('0') ? `27${digits.slice(1)}` : digits;
}

export default function ProviderOpportunityPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params.token;
  const [opportunity, setOpportunity] = useState<Opportunity | null>(null);
  const [loading, setLoading] = useState(true);
  const [replySaved, setReplySaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      const opportunityRequest = fetch(
        `/api/provider-opportunities/${encodeURIComponent(token)}`,
        { cache: 'no-store' },
      );

      const handoffRequest = fetch('/api/account/provider-opportunity-handoff', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
        .then(async (response) => response.ok ? response.json() as Promise<{ target?: string | null }> : { target: null })
        .catch(() => ({ target: null }));

      try {
        const [handoff, opportunityResponse] = await Promise.all([handoffRequest, opportunityRequest]);

        if (!active) return;
        if (handoff.target) {
          router.replace(handoff.target);
          return;
        }

        const payload = await readJson(opportunityResponse);
        if (!active) return;

        setOpportunity(payload.opportunity);
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load opportunity.');
      } finally {
        if (active) setLoading(false);
      }
    }

    if (token) void load();
    return () => { active = false; };
  }, [router, token]);

  const providerName = useMemo(() => {
    const snapshot = opportunity?.providerSnapshot;
    if (!snapshot) return 'Service provider';
    if (typeof snapshot.name === 'string' && snapshot.name.trim()) return snapshot.name;
    const firstName = typeof snapshot.first_name === 'string' ? snapshot.first_name : '';
    const lastName = typeof snapshot.last_name === 'string' ? snapshot.last_name : '';
    return `${firstName} ${lastName}`.trim() || 'Service provider';
  }, [opportunity]);

  async function sendReply(reply: ProviderReplyPayload) {
    await readJson(await fetch(`/api/provider-opportunities/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reply),
    }));
    setReplySaved(true);
  }

  if (loading) {
    return <main className={`${polish.scope} flex min-h-screen items-center justify-center bg-[#9FCB8A] text-[#203020]`}><div className="rounded-3xl bg-[#FFF6D8] p-8 text-center shadow-xl shadow-[#355332]/20"><Loader2 className="mx-auto animate-spin text-[#B67B00]" size={36} /><p className="mt-4 text-sm font-bold">Opening project opportunity…</p></div></main>;
  }

  if (error && !opportunity) {
    return <main className={`${polish.scope} flex min-h-screen items-center justify-center bg-[#9FCB8A] px-5 text-[#2D1F1F]`}><section className="max-w-md rounded-3xl border-2 border-[#C95D65] bg-[#FFDDE2] p-7 text-center shadow-xl shadow-[#355332]/20"><AlertTriangle className="mx-auto text-[#A6323B]" size={36} /><h1 className="mt-4 text-2xl font-black">Opportunity unavailable</h1><p className="mt-3 text-sm leading-6 text-[#6E3439]">{error}</p></section></main>;
  }

  if (!opportunity) return null;
  const project = opportunity.project;
  const leadLocked = opportunity.leadAccess.locked;
  const businessSignInHref = `/provider-opportunity/${encodeURIComponent(token)}/business`;

  if (opportunity.customerContact) {
    const contact = opportunity.customerContact;
    const whatsappHref = `https://wa.me/${whatsappNumber(contact.phone)}?text=${encodeURIComponent(`Hi ${contact.name}, this is ${providerName} from Skills Connect Pro regarding your project: ${project.title}.`)}`;
    return (
      <main className={`${polish.scope} min-h-screen bg-[#9FCB8A] px-4 py-6 text-[#203020] md:px-8 md:py-10`}>
        <div className="mx-auto max-w-3xl space-y-4">
          <header className="rounded-[1.75rem] border-2 border-[#D3A826] bg-[#FFF0A8] p-6 shadow-xl shadow-[#355332]/20 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-[#5B4300]"><ShieldCheck size={15} /> Skills Connect Pro</div>
              <Link href={businessSignInHref} className="inline-flex items-center gap-2 rounded-full border border-[#8B6C18] bg-[#FFF9DF] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-[#5B4300]"><BriefcaseBusiness size={14} /> My Business Workspace</Link>
            </div>
            <div className="mt-5 flex items-start gap-4"><CheckCircle2 className="mt-1 shrink-0 text-[#21885A]" size={38} /><div><p className="text-xs font-black uppercase tracking-wider text-[#21885A]">Customer selected you</p><h1 className="mt-2 text-3xl font-black md:text-4xl">You’re connected</h1><p className="mt-3 text-sm leading-6 text-[#4F5D4A]">The customer confirmed your response for <strong>{project.title}</strong>. Their details are shown only because you are the selected provider.</p></div></div>
          </header>

          <article className="rounded-[1.75rem] border-2 border-[#7CAD6E] bg-[#FFF9E8] p-6 shadow-lg shadow-[#355332]/15 md:p-7">
            <div className="flex items-center gap-3"><LockKeyhole className="text-[#B07800]" size={20} /><h2 className="text-xl font-black">Customer contact</h2></div>
            <div className="mt-5 rounded-2xl bg-[#EAF3DE] p-5">
              <p className="text-2xl font-black">{contact.name}</p>
              <p className="mt-2 flex items-center gap-2 text-sm text-[#4F5D4A]"><MapPin size={16} /> {contact.location}</p>
              <p className="mt-1 text-xs text-[#65735E]">{[contact.suburb, contact.city].filter(Boolean).join(', ')}</p>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <a href={`tel:${contact.phone}`} className="flex items-center justify-center gap-2 rounded-xl border-2 border-[#C18A00] bg-[#FFC21A] px-4 py-3.5 text-sm font-black text-[#2E2200]"><Phone size={18} /> Call {contact.phone}</a>
              <a href={whatsappHref} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-xl border-2 border-[#21885A] bg-[#C8F0D2] px-4 py-3.5 text-sm font-black text-[#173B28]"><MessageCircle size={18} /> WhatsApp customer</a>
            </div>
            {contact.email && <p className="mt-4 text-sm text-[#4F5D4A]">Email: <a className="font-bold underline" href={`mailto:${contact.email}`}>{contact.email}</a></p>}
            <p className="mt-5 rounded-2xl border border-[#B8CFAE] bg-[#F3F8ED] p-4 text-xs leading-5 text-[#52644E]">Use these details only for this project. Skills Connect Pro has closed the opportunity to other providers.</p>
          </article>

          <article className="rounded-[1.75rem] border-2 border-[#7CAD6E] bg-[#FFF9E8] p-6 shadow-lg shadow-[#355332]/15">
            <div className="flex items-center gap-3"><Wrench className="text-[#B07800]" size={19} /><h2 className="text-lg font-black">Project brief</h2></div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#3E493A]">{project.customerDescription}</p>
            {project.media?.some((item) => item.url) && (
              <figure className="mt-4 overflow-hidden rounded-2xl border-2 border-[#B8CFAE] bg-[#F3F8ED] p-3">
                <figcaption className="mb-2 text-[10px] font-black uppercase tracking-wider text-[#52644E]">Customer reference image</figcaption>
                {project.media.filter((item) => item.url).map((item) => (
                  <img key={item.path} src={item.url} alt={item.alt || 'Customer project reference'} loading="lazy" className="max-h-[28rem] w-full rounded-xl object-contain" />
                ))}
              </figure>
            )}
            <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold uppercase tracking-wider"><span className="rounded-xl bg-[#EAF3DE] px-3 py-2">{project.category}</span><span className="rounded-xl bg-[#FFE067] px-3 py-2">{project.urgency}</span><span className="rounded-xl bg-[#EAF3DE] px-3 py-2">{project.serviceArea}</span></div>
          </article>
        </div>
      </main>
    );
  }

  return (
    <main className={`${polish.scope} min-h-screen bg-[#9FCB8A] px-4 py-5 text-[#203020] md:px-8 md:py-8`}>
      <div className="mx-auto max-w-4xl">
        <header data-provider-header className="mb-4 rounded-[1.75rem] border-2 border-[#D3A826] bg-[#FFF0A8] p-5 shadow-xl shadow-[#355332]/20 md:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-[#5B4300]"><ShieldCheck size={15} /> Skills Connect Pro</div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={businessSignInHref} className="inline-flex items-center gap-2 rounded-full border border-[#8B6C18] bg-[#FFF9DF] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-[#5B4300]"><BriefcaseBusiness size={14} /> Explore My Business Workspace</Link>
              <span className={`rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-wider ${leadLocked ? 'border-[#8B5B00] bg-[#3B2C08] text-[#FFE689]' : 'border-[#D3A826] bg-[#FFE067] text-[#4A3600]'}`}>{leadLocked ? 'New lead · unlock to respond' : 'Quick reply · about 1 minute'}</span>
            </div>
          </div>
          <h1 className="mt-4 text-3xl font-black leading-tight md:text-4xl">{project.title}</h1>
          <p className="mt-2 text-sm leading-6 text-[#4F5D4A]">Hi {providerName}. Can you assist with this job? <span data-vernac-inline>· Ungakwazi yini ukwenza lo msebenzi?</span></p>
          <div data-opportunity-meta className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold uppercase tracking-wider"><span className="rounded-xl bg-[#FFFFFF]/80 px-3 py-2">{project.category}</span><span className="rounded-xl bg-[#FFD45C] px-3 py-2 text-[#4A3500]">{project.urgency}</span><span className="flex items-center gap-1 rounded-xl bg-[#FFFFFF]/80 px-3 py-2"><MapPin size={13} /> {project.serviceArea}</span></div>
          {!leadLocked && <div className="mt-4"><ProviderReplyShortcut /></div>}
          <Link href={businessSignInHref} prefetch={false} className="mt-4 flex items-center justify-between gap-3 rounded-2xl border-2 border-[#D3A826] bg-[#201a08] p-4 text-[#FFF9E8]"><span><strong className="block text-base">Your free Business Workspace is ready</strong><span className="block mt-1 text-xs">See your lead access, progress and business growth options. No login required for this preview.</span></span><ArrowRight size={22} className="shrink-0 text-[#FFD45C]" /></Link>
        </header>
        {(replySaved || opportunity.currentResponse) && <ProviderAvailabilityControl token={token} />}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_390px]">
          <section className="space-y-4">
            {leadLocked && <article data-provider-lead-preview className="rounded-[1.75rem] border-2 border-[#B58D21] bg-[#FFF9E8] p-5 shadow-lg shadow-[#355332]/15 md:p-6"><div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-2xl bg-[#FFE067] text-[#5E4300]"><LockKeyhole size={19} /></span><div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#987300]">Opportunity preview</p><h2 className="text-lg font-black">A new local job is waiting</h2></div></div><p className="mt-4 text-sm leading-6 text-[#4F5D4A]">You can see the job category, urgency and service area. Unlock your lead access to view the full brief, images and customer response options.</p><div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold uppercase tracking-wider"><span className="rounded-xl bg-[#EAF3DE] px-3 py-2">{project.category}</span><span className="rounded-xl bg-[#FFE067] px-3 py-2 text-[#4A3500]">{project.urgency}</span><span className="flex items-center gap-1 rounded-xl bg-[#FFFFFF]/80 px-3 py-2"><MapPin size={13} /> {project.serviceArea}</span></div></article>}
            {!leadLocked && <article data-provider-job-card className="rounded-[1.75rem] border-2 border-[#7CAD6E] bg-[#FFF9E8] p-5 shadow-lg shadow-[#355332]/15 md:p-6">
              <div className="flex items-center gap-3"><Wrench className="text-[#B07800]" size={19} /><div><h2 className="text-lg font-black">Job overview</h2><span data-vernac>Imininingwane yomsebenzi</span></div></div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#3E493A]">{project.customerDescription}</p>
              {opportunity.currentResponse?.customerClarification && (
                <div className="mt-4 rounded-2xl border-2 border-[#55A979] bg-[#E6F8DF] p-4">
                  <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-[#21885A]">
                    <MessageCircle size={15} /> Customer clarification received
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm font-bold leading-6 text-[#244A32]">“{opportunity.currentResponse.customerClarification}”</p>
                  <p className="mt-2 text-[11px] leading-5 text-[#52644E]">You can update your response below. Customer phone, WhatsApp and email remain hidden until they select and connect with you.</p>
                </div>
              )}
              {project.media?.some((item) => item.url) && (
                <figure className="mt-4 overflow-hidden rounded-2xl border-2 border-[#B8CFAE] bg-[#F3F8ED] p-3">
                  <figcaption className="mb-2 text-[10px] font-black uppercase tracking-wider text-[#52644E]">Customer reference image</figcaption>
                  {project.media.filter((item) => item.url).map((item) => (
                    <img key={item.path} src={item.url} alt={item.alt || 'Customer project reference'} loading="lazy" className="max-h-[28rem] w-full rounded-xl object-contain" />
                  ))}
                </figure>
              )}
              <div className="mt-4 grid gap-2 sm:grid-cols-2"><div data-job-fact className="rounded-2xl bg-[#EAF3DE] p-3.5"><p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[#60705A]"><CalendarClock size={13} /> Preferred time <span data-vernac-inline>· Isikhathi esithandwayo</span></p><p className="mt-1.5 text-sm font-bold">{formatDate(project.preferredDate)}</p></div><div data-job-fact className="rounded-2xl bg-[#EAF3DE] p-3.5"><p className="text-[10px] font-bold uppercase tracking-wider text-[#60705A]">Customer estimate <span data-vernac-inline>· Isilinganiso sekhasimende</span></p><p className="mt-1.5 text-sm font-bold">{project.estimatedMin === null && project.estimatedMax === null ? 'Not supplied' : `${formatMoney(project.estimatedMin, project.estimateCurrency)} – ${formatMoney(project.estimatedMax, project.estimateCurrency)}`}</p></div></div>
              {project.aiSummary && <details className="mt-4 rounded-2xl border border-[#B8CFAE] bg-[#F3F8ED] p-4"><summary className="cursor-pointer text-xs font-black uppercase tracking-wider text-[#52644E]">View preliminary assessment</summary><p className="mt-3 text-sm leading-6 text-[#3E493A]">{project.aiSummary}</p></details>}
              {project.likelyIssue && <p className="mt-4 text-sm text-[#4F5D4A]"><strong className="text-[#203020]">Likely issue:</strong> {project.likelyIssue}</p>}
              <p className="mt-4 flex items-center gap-2 text-xs text-[#65735E]"><Clock3 size={14} /> Reply by {formatDate(opportunity.responseDeadline)}</p>
            </article>}
            {!leadLocked && project.safetyNotes.length > 0 && <article className="rounded-[1.75rem] border-2 border-[#D9A52D] bg-[#FFF0B8] p-5"><h2 className="font-black text-[#5F4300]">Safety notes</h2><ul className="mt-3 space-y-2 text-sm text-[#6F5414]">{project.safetyNotes.map((note) => <li key={note}>• {note}</li>)}</ul></article>}
          </section>

          {leadLocked ? <aside data-provider-lead-lock className="h-fit rounded-[1.75rem] border-2 border-[#D1A93C] bg-[#201a08] p-5 text-[#FFF9E8] shadow-xl shadow-[#355332]/20 lg:sticky lg:top-5"><div className="flex items-start justify-between gap-3"><span className="flex size-11 items-center justify-center rounded-2xl bg-[#FFD45C] text-[#4A3500]"><Sparkles size={21} /></span><span className="rounded-full border border-[#FFE067]/40 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#FFE067]">Lead access paused</span></div><h2 className="mt-5 text-2xl font-black leading-tight">More customer opportunities</h2><p className="mt-3 text-sm leading-6 text-[#E7DDBA]">{opportunity.leadAccess.limitMessage || 'Your lead allowance is unavailable. Refresh before purchasing.'}</p><div className="mt-5 rounded-2xl border border-[#FFE067]/25 bg-white/5 p-4"><p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#FFE067]">Your free lead access</p><div className="mt-2 flex items-end justify-between"><strong className="text-3xl font-black">{opportunity.leadAccess.freeLeadsUsed}<span className="text-base text-[#E7DDBA]"> / {opportunity.leadAccess.freeLeadLimit}</span></strong><span className="text-xs font-bold text-[#E7DDBA]">Free leads used</span></div></div><div className="mt-4 grid grid-cols-3 gap-2"><span className="rounded-xl bg-[#FFF7DC] px-2 py-3 text-center text-xs font-black text-[#3B2C08]">Starter<br /><strong>R{planRand.starter_monthly}/mo</strong><br />15 leads</span><span className="rounded-xl bg-[#FFD45C] px-2 py-3 text-center text-xs font-black text-[#3B2C08]">Growth<br /><strong>R{planRand.growth_monthly}/mo</strong><br />40 leads</span><span className="rounded-xl bg-[#FFF7DC] px-2 py-3 text-center text-xs font-black text-[#3B2C08]">Pro<br /><strong>R{planRand.pro_monthly}/mo</strong><br />100 leads</span></div><Link href={`/provider-plans?provider=${encodeURIComponent(opportunity.providerId)}`} data-provider-unlock className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFD45C] px-4 py-3.5 text-sm font-black text-[#342600]">Unlock this lead <ArrowRight size={18} /></Link><Link href="/provider-plans" className="mt-3 flex items-center justify-center text-xs font-bold text-[#FFE689] underline underline-offset-4">Compare monthly plans and once-off packs</Link></aside> : (
            <OpportunityResponseForm
              key={opportunity.invitationId}
              urgency={project.urgency}
              existingReply={opportunity.currentResponse}
              workspaceHref={businessSignInHref}
              onReply={sendReply}
            />
          )}
        </div>
      </div>
    </main>
  );
}
