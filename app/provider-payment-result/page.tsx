import Link from 'next/link';
import { PlanDetailLayout, PlanNotice } from '../plans/PlanDetailLayout';
import styles from '../plans/plans-hero.module.css';

export default async function ProviderPaymentResultPage({ searchParams }: { searchParams: Promise<{ cancelled?: string }> }) {
  const { cancelled } = await searchParams;
  const cancelledPayment = cancelled === '1';
  return <PlanDetailLayout backHref="/plans?audience=providers" title={cancelledPayment?'Payment cancelled':'We are confirming your payment'}
    status={cancelledPayment?'Checkout closed':'Awaiting verified confirmation'} upcoming={!cancelledPayment}
    description={cancelledPayment?'You can return to the plans whenever you are ready.':'Provider access changes only after PayFast sends verified payment confirmation.'}>
    <PlanNotice title="Payment status"><p>A browser return does not confirm your payment. If you have already paid, check your provider access before attempting another payment.</p></PlanNotice>
    <Link href="/plans?audience=providers" className={styles.detailAction}>Back to provider options</Link>
  </PlanDetailLayout>;
}
