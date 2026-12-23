import { redirect } from 'next/navigation';
import { getProviderPlan } from '../provider-plans/planCatalog';
import { ProviderCheckoutForm } from './ProviderCheckoutForm';
import { PlanDetailLayout, PlanNotice } from '../plans/PlanDetailLayout';

export default async function ProviderCheckoutPage({ searchParams }: { searchParams: Promise<{ plan?: string; provider?: string }> }) {
  const { plan: slug, provider } = await searchParams;
  const plan = slug ? getProviderPlan(slug) : undefined;
  const providerId = provider && /^\d+$/.test(provider) ? provider : undefined;
  const backHref='/plans?audience=providers'+(providerId?'&provider='+encodeURIComponent(providerId):'');
  if(!plan)redirect(backHref);
  return <PlanDetailLayout backHref={backHref} title={plan.name} price={plan.price} cadence={plan.cadence}
    status="Secure provider checkout" description={plan.summary} features={plan.included}>
    <ProviderCheckoutForm plan={{slug:plan.slug,name:plan.name,price:plan.price,kind:plan.kind}} providerId={providerId}/>
    <PlanNotice title="What happens next"><p>Your provider access changes only after PayFast verifies payment. Your card details are entered on PayFast and are not stored by Skills Connect Pro.</p></PlanNotice>
  </PlanDetailLayout>;
}
