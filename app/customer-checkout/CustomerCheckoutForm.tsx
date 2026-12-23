'use client';

import { useState } from 'react';
import Link from 'next/link';
import styles from '../plans/plans-hero.module.css';
import { LockKeyhole, LoaderCircle } from 'lucide-react';

export function CustomerCheckoutForm({ planCode, price, expectedCents }: { planCode: string; expectedCents: number; price: string }) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function startPayment() {
    setError(null);
    setLoading(true);
    try {
      const response = await fetch('/api/payments/payfast/customer-checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ plan: planCode, expectedCents }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Unable to start secure checkout.');

      const form = document.createElement('form');
      form.method = 'POST';
      form.action = payload.paymentUrl;
      for (const [name, value] of Object.entries(payload.fields || {})) {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = String(value);
        form.appendChild(input);
      }
      document.body.appendChild(form);
      form.submit();
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : 'Unable to start secure checkout.');
      setLoading(false);
    }
  }

  return (
    <div className={styles.planForm}>
      {error && <p role="alert" className={styles.planError}>{error}</p>}
      <button
        type="button"
        data-customer-payment-action
        disabled={loading}
        onClick={startPayment}
        className={styles.detailAction}
      >
        {loading ? <><LoaderCircle className="animate-spin" size={18} /> Opening secure checkout…</> : <><LockKeyhole size={18} aria-hidden="true" /> Pay {price} securely with PayFast</>}
      </button>
      <p className={styles.planTerms}>
        By continuing, you agree to the <Link href="/terms" >Skills Connect Pro terms</Link>.
      </p>
    </div>
  );
}
