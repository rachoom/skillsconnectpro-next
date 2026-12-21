import Image from 'next/image';
import {
  ArrowDown,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CalendarDays,
  Check,
  CircleHelp,
  ClipboardList,
  Eye,
  Loader2,
  MessageSquare,
  Send,
  Sun,
  XCircle,
  Zap,
} from 'lucide-react';
import type { ProviderResponseType } from '@/types/marketplace';
import styles from './ProviderReply.module.css';

export const providerReplyOptions = {
  available_now: { title: 'Available now', helper: 'I can attend immediately', isiZulu: 'Ngiyatholakala manje', icon: Zap },
  available_today: { title: 'Available today', helper: 'I can assist later today', isiZulu: 'Ngiyatholakala namuhla', icon: Sun },
  available_tomorrow: { title: 'Available tomorrow', helper: 'I can assist tomorrow', isiZulu: 'Ngiyatholakala kusasa', icon: CalendarClock },
  available_this_week: { title: 'Available this week', helper: 'Arrange a suitable day', isiZulu: 'Ngiyatholakala kuleli sonto', icon: CalendarDays },
  available_next_week: { title: 'Available next week', helper: 'Suitable for planned work', isiZulu: 'Ngiyatholakala ngesonto elizayo', icon: CalendarDays },
  site_visit: { title: 'Site visit first', helper: 'Inspect before confirming price', isiZulu: 'Ngifuna ukuhlola indawo kuqala', icon: Eye },
  estimate: { title: 'Send estimate', helper: 'Share a preliminary price range', isiZulu: 'Thumela isilinganiso sentengo', icon: Banknote },
  need_information: { title: 'Request details', helper: 'Ask the customer a question', isiZulu: 'Cela imininingwane eyengeziwe', icon: CircleHelp },
  declined: { title: 'Decline this job', helper: 'Let the customer know you can’t assist', isiZulu: 'Angitholakali kulo msebenzi', icon: XCircle },
};

const replyArtwork: Partial<Record<ProviderResponseType, string>> = {
  available_now: 'scheduling', available_today: 'scheduling', available_tomorrow: 'scheduling',
  available_this_week: 'scheduling', available_next_week: 'scheduling', site_visit: 'maintenance',
  estimate: 'quotations', need_information: 'documents',
};

const steps = [
  { label: 'Job brief', icon: ClipboardList },
  { label: 'Your reply', icon: MessageSquare },
  { label: 'Send reply', icon: Send },
];

export function ProviderReplyShortcut() {
  return <a className={styles.shortcut} href="#provider-reply">Go to reply <ArrowDown size={16} aria-hidden="true" /></a>;
}

export function ProviderReplyProgress({ state }: { state: 'choose' | 'ready' | 'sent' }) {
  const completed = { choose: 1, ready: 2, sent: 3 }[state];
  return (
    <ol className={styles.progress} aria-label="Reply progress">
      {steps.map(({ label, icon: Icon }, index) => (
        <li key={label} data-complete={index < completed} aria-current={index === completed ? 'step' : undefined}>
          <span className={styles.segment} aria-hidden="true" />
          <span className={styles.stepLabel}>
            {index < completed ? <Check size={14} aria-hidden="true" /> : <Icon size={14} aria-hidden="true" />}
            {state === 'sent' && index === 2 ? 'Reply sent' : label}
            {index < completed && <span className="sr-only"> complete</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function ProviderReplyHeading({ bilingual, state, updating = false }: {
  bilingual?: boolean;
  state: 'choose' | 'ready' | 'sent';
  updating?: boolean;
}) {
  return (
    <>
      <ProviderReplyProgress state={state} />
      <div className={styles.formHeading}>
        <span className={styles.headingIcon}><Image src="/images/business/icons/contractors.webp" width={64} height={64} alt="" aria-hidden="true" /></span>
        <div>
          <h2 id="provider-reply-heading" tabIndex={-1}>{updating ? 'Update your reply' : 'How can you help?'}</h2>
          {bilingual && <span className={styles.translation} lang="zu">Ungasiza kanjani?</span>}
        </div>
      </div>
    </>
  );
}

export function ProviderReplyChoice({ value, selected, bilingual, onChoose }: {
  value: ProviderResponseType;
  selected: boolean;
  bilingual?: boolean;
  onChoose: (value: ProviderResponseType) => void;
}) {
  const { title, helper, isiZulu, icon: Icon } = providerReplyOptions[value];
  return (
    <button
      type="button"
      className={styles.choice}
      data-provider-option={value}
      data-provider-decline={value === 'declined' ? '' : undefined}
      data-selected={selected}
      aria-pressed={selected}
      onClick={() => onChoose(value)}
    >
      <span className={styles.choiceTop}>
        <span className={styles.choiceIcon}>{replyArtwork[value] ? <Image src={`/images/business/icons/${replyArtwork[value]}.webp`} width={52} height={52} alt="" aria-hidden="true" /> : <Icon size={19} aria-hidden="true" />}</span>
        <span className={styles.choiceIndicator} aria-hidden="true">{selected && <Check size={13} strokeWidth={3} />}</span>
      </span>
      <span className={styles.choiceCopy}>
        <span className={styles.choiceTitle}>{title}</span>
        <span className={styles.choiceHint}>{helper}</span>
        {bilingual && <span className={styles.choiceTranslation} lang="zu">{isiZulu}</span>}
      </span>
    </button>
  );
}

export function ProviderReplyActions({ value, suggested, submitting, bilingual, updating = false }: {
  value: ProviderResponseType;
  suggested: boolean;
  submitting: boolean;
  bilingual?: boolean;
  updating?: boolean;
}) {
  const label = value === 'declined' ? 'Send decline' : value === 'need_information' ? 'Send question' : updating ? 'Update reply' : 'Send reply';
  const translation = value === 'declined' ? 'Thumela ukuthi awutholakali' : value === 'need_information' ? 'Thumela umbuzo' : updating ? 'Buyekeza impendulo' : 'Thumela impendulo';
  return (
    <div className={styles.actions}>
      <div className={styles.selectionSummary} aria-live="polite">
        <span>{suggested ? 'Suggested reply' : 'Your selection'}</span>
        <span>{providerReplyOptions[value].title}</span>
      </div>
      <button type="submit" data-provider-submit className={styles.send} disabled={submitting}>
        <span className={styles.sendLabel}>
          <span>{submitting ? 'Sending…' : label}</span>
          {bilingual && !submitting && <span lang="zu">{translation}</span>}
        </span>
        {submitting ? <Loader2 className={styles.spinner} size={19} aria-hidden="true" /> : <ArrowUpRight size={21} aria-hidden="true" />}
      </button>
    </div>
  );
}

export function ProviderReplyReceipt({ title, message, children }: {
  title: string;
  message: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={styles.receipt} data-provider-receipt>
      <ProviderReplyProgress state="sent" />
      <div className={styles.receiptBody}>
        <span className={styles.receiptIcon}><Check size={36} strokeWidth={2.5} aria-hidden="true" /></span>
        <div role="status">
          <h2>{title}</h2>
          <p>{message}</p>
        </div>
        {children}
      </div>
    </div>
  );
}
