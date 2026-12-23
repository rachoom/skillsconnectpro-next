import {canStartHomeownerCheckout} from '@/services/publicPlanOffers.mjs';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Mail } from 'lucide-react';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { CustomerCheckoutForm } from './CustomerCheckoutForm';
import { PlanDetailLayout, PlanNotice } from '../plans/PlanDetailLayout';
import styles from '../plans/plans-hero.module.css';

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

  const price = `R${(plan.price_cents / 100).toLocaleString('en-ZA')}`;
  return (
    <PlanDetailLayout backHref="/plans?audience=homeowners" status="Secure homeowner checkout" title={plan.name}
      price={price} cadence={`once-off · ${plan.duration_days} days`}
      description={`Access your project tools for ${plan.duration_days} days with no automatic renewal. No account is required before payment.`}>
      <CustomerCheckoutForm planCode={plan.code} expectedCents={plan.price_cents} price={price}/>
      <PlanNotice title="What happens next">
        <p>PayFast handles payment securely. If you are not signed in, keep your confirmation link and secure your guest purchase to an account within 24 hours. Your card details are not stored by Skills Connect Pro.</p>
      </PlanNotice>
      {user ? <PlanNotice title="You are signed in"><p>Your plan will be linked to your account once PayFast confirms payment.</p></PlanNotice>
      : <PlanNotice title="Prefer to sign in first?">
        <p>Sign in to link your purchase to your account automatically.</p>
        <Link href={`/sign-in?next=${encodeURIComponent(checkoutPath)}`} className={styles.planSecondary}><Mail size={18} aria-hidden="true"/> Sign in with email or Google</Link>
        <p>Sign-in is optional. You will return here with the same plan and price.</p>
      </PlanNotice>}
    </PlanDetailLayout>
  );
}
