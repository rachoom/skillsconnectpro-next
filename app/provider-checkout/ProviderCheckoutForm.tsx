'use client';

import { useState } from 'react';
import Link from 'next/link';
import styles from '../plans/plans-hero.module.css';
import { ArrowRight, LoaderCircle } from 'lucide-react';

type Plan = { slug: string; name: string; price: string; kind: 'subscription' | 'lead_pack' };

export function ProviderCheckoutForm({ plan, providerId }: { plan: Plan; providerId?: string }) {
  const [identity, setIdentity] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function startPayment() {
    setError(null); setLoading(true);
    try {
      const response = await fetch('/api/payments/payfast/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plan: plan.slug, expectedPrice: plan.price, providerId, providerIdentity: identity }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Unable to start secure checkout.');
      const form = document.createElement('form'); form.method = 'POST'; form.action = payload.paymentUrl;
      for (const [name, value] of Object.entries(payload.fields || {})) { const input = document.createElement('input'); input.type = 'hidden'; input.name = name; input.value = String(value); form.appendChild(input); }
      document.body.appendChild(form); form.submit();
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : 'Unable to start secure checkout.'); setLoading(false);
    }
  }

  return <div className={styles.planForm}>
    {!providerId && <label >Email or mobile number used when you joined Skills Connect Pro<input value={identity} onChange={(event) => setIdentity(event.target.value)} placeholder="you@example.com or 071 234 5678" className={styles.planInput} /></label>}
    {plan.kind === 'subscription' && <p className={styles.planTerms}>Monthly plans are securely collected by card through PayFast. You can cancel future renewals at any time under the provider billing terms.</p>}
    {error && <p role="alert" className={styles.planError}>{error}</p>}
    <button type="button" disabled={loading || (!providerId && !identity.trim())} onClick={startPayment} className={styles.detailAction}>{loading ? <><LoaderCircle className="animate-spin" size={18} /> Opening secure checkout…</> : <>Continue to PayFast <ArrowRight size={18} /></>}</button>
    <p className={styles.planTerms}>By continuing, you agree to the <Link href="/terms" >Provider Billing Terms</Link>. Provider access changes only after PayFast confirms the payment.</p>
  </div>;
}
