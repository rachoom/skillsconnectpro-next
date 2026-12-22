'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import {
  ProviderReplyActions,
  ProviderReplyChoice,
  ProviderReplyHeading,
  ProviderReplyReceipt,
} from '@/components/ProviderReply';
import styles from '@/components/ProviderReply.module.css';
import type { ProviderResponseType as ResponseType } from '@/types/marketplace';

const visitResponses: ResponseType[] = ['site_visit', 'estimate', 'need_information'];

function availabilityOptions(urgency: string): ResponseType[] {
  switch (urgency) {
    case 'emergency':
    case 'urgent':
      return ['available_now', 'available_today', 'available_tomorrow'];
    case 'large_project':
      return ['available_this_week', 'available_next_week'];
    default:
      return ['available_tomorrow', 'available_this_week', 'available_next_week'];
  }
}

const times = [
  { value: 'unsure', label: 'Not sure yet', isiZulu: 'Angikaqiniseki' },
  { value: 'morning', label: 'Morning', isiZulu: 'Ekuseni', start: 8, end: 11 },
  { value: 'midday', label: 'Late morning', isiZulu: 'Ngasekupheleni kwasekuseni', start: 11, end: 14 },
  { value: 'afternoon', label: 'Afternoon', isiZulu: 'Ntambama', start: 14, end: 17 },
  { value: 'evening', label: 'After 5pm', isiZulu: 'Ngemva kuka-5 ntambama', start: 17, end: 20 },
] as const;

type TimeSlot = typeof times[number]['value'];

type ExistingReply = { responseType: ResponseType; providerMessage: string | null };

export type ProviderReplyPayload = {
  responseType: ResponseType;
  arrivalWindowStart: string | null;
  arrivalWindowEnd: string | null;
  siteVisitFee: number | null;
  estimateMin: number | null;
  estimateMax: number | null;
  providerMessage: string;
};

function amount(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function arrivalWindow(response: ResponseType, time: TimeSlot) {
  if (response === 'available_now') {
    const start = new Date();
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    return { arrivalWindowStart: start.toISOString(), arrivalWindowEnd: end.toISOString() };
  }
  const slot = times.find((item) => item.value === time && 'start' in item);
  if ((response !== 'available_today' && response !== 'available_tomorrow') || !slot || !('start' in slot)) {
    return { arrivalWindowStart: null, arrivalWindowEnd: null };
  }
  const start = new Date();
  if (response === 'available_tomorrow') start.setDate(start.getDate() + 1);
  start.setHours(slot.start, 0, 0, 0);
  const end = new Date(start);
  end.setHours(slot.end, 0, 0, 0);
  return { arrivalWindowStart: start.toISOString(), arrivalWindowEnd: end.toISOString() };
}

type Props = { urgency: string; existingReply?: ExistingReply | null } & (
  | { preview: true; workspaceHref?: never; onReply?: never }
  | { preview?: false; workspaceHref: string; onReply: (reply: ProviderReplyPayload) => Promise<void> }
);

export function OpportunityResponseForm({ urgency, existingReply, workspaceHref, onReply, preview }: Props) {
  const availability = availabilityOptions(urgency.trim().toLowerCase());
  const options = [...availability, ...visitResponses, 'declined' as const];
  const priorResponse = existingReply?.responseType;
  if (priorResponse && !options.includes(priorResponse)) options.unshift(priorResponse);

  const suggested = availability[0] === 'available_now' ? 'available_today' : availability[0];
  const [response, setResponse] = useState<ResponseType>(priorResponse ?? suggested);
  const [choiceMade, setChoiceMade] = useState(Boolean(priorResponse));
  const [time, setTime] = useState<TimeSlot>('unsure');
  const [providerMessage, setProviderMessage] = useState(existingReply?.providerMessage ?? '');
  const [siteVisitFee, setSiteVisitFee] = useState('');
  const [estimateMin, setEstimateMin] = useState('');
  const [estimateMax, setEstimateMax] = useState('');
  const [pricingOpen, setPricingOpen] = useState(priorResponse === 'site_visit' || priorResponse === 'estimate');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const askingQuestion = response === 'need_information';

  function chooseResponse(value: ResponseType) {
    setResponse(value);
    setChoiceMade(true);
    setError('');
    if (value === 'declined') setPricingOpen(false);
    if (value === 'site_visit' || value === 'estimate') setPricingOpen(true);
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      if (!preview) await onReply({
        responseType: response,
        ...arrivalWindow(response, time),
        ...(response === 'declined' ? {siteVisitFee:null,estimateMin:null,estimateMax:null} : {
        siteVisitFee: amount(siteVisitFee),
        estimateMin: amount(estimateMin),
        estimateMax: amount(estimateMax),
        }),
        providerMessage,
      });
      setSubmitted(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save response.');
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div id="provider-reply" className={styles.receiptTarget} tabIndex={-1} ref={(node) => { node?.focus(); }}>
        <ProviderReplyReceipt
          title={preview ? 'Preview complete' : response === 'declined' ? 'Decline sent' : 'Reply sent'}
          message={preview ? 'This was a sample job. Your selection stays in this preview.' : 'Your reply has been added to the customer’s project.'}
        >
          {preview && <button type="button" className={styles.receiptAction} onClick={() => setSubmitted(false)}>Try another reply</button>}
          {workspaceHref && <Link className={styles.receiptAction} href={workspaceHref}>Open Business Mode <ArrowUpRight size={16} aria-hidden="true" /></Link>}
        </ProviderReplyReceipt>
      </div>
    );
  }

  return (
    <form
      id="provider-reply"
      tabIndex={-1}
      className={styles.form}
      data-provider-reply
      data-provider-response-form
      aria-labelledby="provider-reply-heading"
      onSubmit={sendReply}
    >
      <ProviderReplyHeading bilingual state={choiceMade || submitting ? 'ready' : 'choose'} updating={Boolean(existingReply)} />

      <fieldset className={styles.controls} disabled={submitting}>
        <div className={styles.choices} role="group" aria-label="Choose your reply">
          {options.map((value) => (
            <ProviderReplyChoice key={value} value={value} selected={value === response} bilingual onChoose={chooseResponse} />
          ))}
        </div>

        {(response === 'available_today' || response === 'available_tomorrow') && (
          <div className={styles.detailRow} role="group" aria-labelledby="provider-arrival-label">
            <div id="provider-arrival-label">
              <span className={styles.detailLabel}>Estimated arrival window</span>
              <span className={styles.translation} lang="zu">Isikhathi engingafika ngaso</span>
            </div>
            <div className={styles.timeOptions}>
              {times.map((slot) => (
                <button key={slot.value} type="button" data-provider-time aria-pressed={time === slot.value} data-selected={time === slot.value} onClick={() => setTime(slot.value)}>
                  {slot.label}<span className={styles.translation} lang="zu">{slot.isiZulu}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {(response === 'available_this_week' || response === 'available_next_week') && (
          <p className={styles.note}>You can confirm the day once the customer chooses your reply.</p>
        )}

        {response !== 'declined' && <div className={styles.detailRow}>
          <button className={styles.disclosure} type="button" data-provider-pricing aria-expanded={pricingOpen} aria-controls="provider-reply-pricing" onClick={() => setPricingOpen((open) => !open)}>
            <span><span className={styles.detailLabel}>Add pricing details</span><span className={styles.translation}>Optional · site visit fee or estimate</span></span>
            <ChevronDown size={19} aria-hidden="true" />
          </button>
          <div id="provider-reply-pricing" hidden={!pricingOpen}>
            {pricingOpen && (
              <div className={styles.pricing}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Site visit fee (R)<span className={styles.translation} lang="zu">Imali yokuhlola indawo</span></span>
                  <input inputMode="decimal" value={siteVisitFee} onChange={(event) => setSiteVisitFee(event.target.value)} placeholder="e.g. 250" />
                </label>
                <div className={styles.priceGrid}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Estimate from (R)<span className={styles.translation} lang="zu">Kusukela</span></span>
                    <input inputMode="decimal" value={estimateMin} onChange={(event) => setEstimateMin(event.target.value)} placeholder="Minimum" />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Estimate to (R)<span className={styles.translation} lang="zu">Kuze kufike</span></span>
                    <input inputMode="decimal" value={estimateMax} onChange={(event) => setEstimateMax(event.target.value)} placeholder="Maximum" />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>}

        <label className={styles.field}>
          <span className={styles.fieldLabel}>
            {askingQuestion ? 'Your question' : 'Message to customer (optional)'}
            <span className={styles.translation} lang="zu">{askingQuestion ? 'Umbuzo wakho' : 'Umlayezo oya ekhasimendeni'}</span>
          </span>
          <textarea value={providerMessage} onChange={(event) => setProviderMessage(event.target.value)} placeholder={askingQuestion ? 'What do you need to know?' : 'Add a quick note'} />
        </label>
      </fieldset>

      {error && <p className={styles.problem} role="alert">{error}</p>}
      <ProviderReplyActions value={response} suggested={!choiceMade} submitting={submitting} bilingual updating={Boolean(existingReply)} />
    </form>
  );
}
