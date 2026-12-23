import {canStartHomeownerCheckout} from '@/services/publicPlanOffers.mjs';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, CreditCard, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { CustomerCheckoutForm } from './CustomerCheckoutForm';
import { CustomerTransactionShell } from '@/components/CustomerTransactionShell';

export const dynamic = 'force-dynamic';

export default async function CustomerCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const { plan: planCode } = await searchParams;
  const code = typeof planCode === 'string' ? planCode : '';
  if (!canStartHomeownerCheckout(code)) {
    redirect('/plans?audience=homeowners');
  }

  const { user } = await getAuthenticatedAccount();
  const checkoutPath = `/customer-checkout?plan=${encodeURIComponent(code)}`;

  const { data: plan, error } = await getSupabaseAdmin()
    .from('plans')
    .select('code,name,price_cents,duration_days,active')
    .eq('code', code)
    .eq('active', true)
    .maybeSingle();

  if (error || !plan || !plan.duration_days || plan.price_cents <= 0) {
    redirect('/plans?audience=homeowners');
  }

  const price = new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
    maximumFractionDigits: 0,
  }).format(plan.price_cents / 100);

  return (
    <CustomerTransactionShell label="Secure homeowner checkout">
      <div className="mx-auto max-w-2xl">
        <Link href="/plans?audience=homeowners" data-transaction-secondary className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#ffe17a]">
          <ArrowLeft size={17} /> Back to homeowner plans
        </Link>

        <section className="mt-7 overflow-hidden rounded-[2rem] border border-[#ffd75f]/30 bg-[linear-gradient(145deg,rgba(20,30,22,.92),rgba(6,14,8,.98))] p-6 shadow-2xl shadow-black/35 md:p-9">
          <div data-transaction-panel="icon" className="flex size-12 items-center justify-center rounded-2xl border border-[#ffd75f]/35 bg-[#ffd75f]/10 text-[#ffe17a]">
            <CreditCard size={23} />
          </div>
          <h1 className="mt-3 text-3xl font-black text-white">{plan.name} · {price}</h1>
          <p className="mt-4 text-sm leading-7 text-white/68">
            This is a once-off {plan.duration_days}-day project pass. Continue straight to PayFast — no Skills Connect Pro account is required before payment.
          </p>

          <div data-transaction-panel="summary" className="mt-7 grid grid-cols-[1fr_auto] items-end gap-5 rounded-2xl border border-[#ffd75f]/22 bg-[#ffd75f]/[.07] p-5">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[.16em] text-[#ffe17a]">Order summary</p>
              <p className="mt-2 text-sm font-bold text-white">{plan.name}</p>
              <p className="mt-1 text-xs text-white/50">{plan.duration_days} days · once-off · no automatic renewal</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-black uppercase tracking-[.14em] text-white/45">Total today</p>
              <p className="mt-1 text-3xl font-black text-[#ffe17a]">{price}</p>
            </div>
          </div>

          <CustomerCheckoutForm planCode={plan.code} expectedCents={plan.price_cents} price={price} />

          <div data-transaction-panel="details" className="mt-5 rounded-2xl border border-white/12 bg-black/25 p-5 backdrop-blur-xl">
            <div className="flex gap-3">
              <LockKeyhole className="mt-0.5 shrink-0 text-[#ffe17a]" size={19} />
              <div>
                <h2 className="font-black text-white">What happens next</h2>
                <p className="mt-2 text-sm leading-6 text-white/62">
                  PayFast handles the payment securely. If you are not signed in, you can secure the purchased plan to an account after payment — without blocking checkout first. Keep your confirmation link and secure guest purchases within 24 hours.
                </p>
              </div>
            </div>
          </div>

          <div data-transaction-panel="secure" className="mt-6 flex gap-3 rounded-2xl border border-[#55d995]/20 bg-[#0b2a19] p-4 text-white">
            <ShieldCheck className="shrink-0 text-[#65f3a7]" size={19} />
            <p className="text-sm leading-6">Your card details are entered on PayFast and are not stored by Skills Connect Pro.</p>
          </div>

          {user ? (
            <div data-transaction-panel="secure" className="mt-6 rounded-2xl border border-[#55d995]/25 bg-[#0b2a19] p-5">
              <p className="font-bold text-white">You are signed in</p>
              <p className="mt-2 text-sm leading-6 text-white/70">Your plan will be linked to your account once PayFast confirms payment.</p>
            </div>
          ) : (
            <div data-transaction-panel="details" className="mt-6 rounded-2xl border border-[#ffd75f]/25 bg-[#ffd75f]/[.07] p-5">
              <h2 className="font-black text-white">Prefer to sign in first?</h2>
              <p className="mt-2 text-sm leading-6 text-white/70">Sign in to link your purchase to your account automatically.</p>
              <Link
                href={`/sign-in?next=${encodeURIComponent(checkoutPath)}`}
                data-transaction-secondary
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#ffd75f]/60 px-4 py-3.5 text-sm font-black text-[#ffe17a] transition hover:bg-[#ffd75f]/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffd75f]"
              >
                <Mail size={18} aria-hidden="true" /> Sign in with email or Google
              </Link>
              <p className="mt-3 text-xs leading-5 text-white/60">Sign-in is optional. You will return here with the same plan and price.</p>
            </div>
          )}

        </section>
      </div>
    </CustomerTransactionShell>
  );
}
