'use client';

import { useState, type FormEvent } from 'react';
import styles from './business.module.css';

export function BusinessEnquiryForm() {
  const [type, setType] = useState<'demo' | 'founding_partner'>('demo');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage('');
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    try {
      const response = await fetch('/api/business/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, enquiryType: type }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to send your enquiry.');
      setSent(true);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); }
  }

  return <div className={styles.formPanel}>
    {sent ? <div role="status" className={styles.sent}><span>✓</span><h3>Thank you. Your enquiry is in.</h3><p>Our team will review your details and contact you to discuss the next step.</p></div> : <form onSubmit={submit}>
      <h3>Let’s talk about your operations.</h3>
      <p>Tell us a little about your organisation. There is no commitment at this stage.</p>
      <div className={styles.typeChoice}><button type="button" aria-pressed={type === 'demo'} onClick={() => setType('demo')}>Book a demo</button><button type="button" aria-pressed={type === 'founding_partner'} onClick={() => setType('founding_partner')}>Founding partner</button></div>
      <label>Company name<input required name="companyName" maxLength={140} autoComplete="organization" /></label>
      <div className={styles.formGrid}><label>Your name<input required name="contactName" maxLength={100} autoComplete="name" /></label><label>Work email<input required type="email" name="email" maxLength={254} autoComplete="email" /></label></div>
      <div className={styles.formGrid}><label>Phone number<input name="phone" required={type === 'founding_partner'} type="tel" maxLength={40} autoComplete="tel" /></label><label>Industry<input name="industry" maxLength={100} placeholder="e.g. Property management" /></label></div>
      <div className={styles.formGrid}><label>Properties or sites<input name="propertyCount" maxLength={50} placeholder="e.g. 12 buildings" /></label><label>Requests per month<input name="monthlyVolume" maxLength={50} placeholder="Approximate is fine" /></label></div>
      <label>What takes most of your team's time?<textarea name="challenges" maxLength={1500} rows={3} placeholder="Tell us about the maintenance work you would like to simplify." /></label>
      <label>What would you consider outsourcing?<textarea name="outsourcingInterest" maxLength={1000} rows={2} placeholder="Sourcing, follow-ups, quotations, scheduling…" /></label>
      <input tabIndex={-1} autoComplete="off" className={styles.honeypot} name="website" aria-hidden="true" />
      {message && <p role="alert" className={styles.error}>{message}</p>}
      <button disabled={busy} className={styles.submit}>{busy ? 'Sending…' : type === 'demo' ? 'Request a demo' : 'Become a founding partner'}</button>
      <small>We use these details only to respond to your business enquiry.</small>
    </form>}
  </div>;
}
