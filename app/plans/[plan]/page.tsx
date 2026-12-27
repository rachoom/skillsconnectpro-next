import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import {getUpcomingPlan} from '@/services/publicPlanOffers.mjs';
import { PlanDetailLayout, PlanNotice } from '../PlanDetailLayout';
import styles from '../plans-hero.module.css';
import {commercialSandboxConfig} from '@/services/payments/commercialSandbox';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {CommercialSandboxForm} from '../CommercialSandboxForm';
export const dynamic='force-dynamic';

type Props={params:Promise<{plan:string}>;searchParams:Promise<{returned?:string;cancelled?:string}>};
export async function generateMetadata({params}:Props){
  const offer=getUpcomingPlan((await params).plan);
  return {title:offer?offer.name+' | Skills Connect Pro':'Plans | Skills Connect Pro'};
}
export default async function PlanDetails({params,searchParams}:Props){
  const code=(await params).plan;
  const offer=getUpcomingPlan(code);
  if(!offer)notFound();
  const enabled=Boolean(commercialSandboxConfig());
  const account=enabled?await getAuthenticatedAccount():null;
  const property=offer.audience==='property';
  const owners=enabled&&account?.user&&property?await account.supabase.from('business_memberships').select('organisation_id,business_organisations(name)').eq('user_id',account.user.id).eq('role','owner'):null;
  const organisations=(owners?.data??[]).map(x=>({id:String(x.organisation_id),name:String((x.business_organisations as unknown as {name?:string})?.name??'Property workspace')}));
  const result=await searchParams;
  return <PlanDetailLayout backHref={'/plans?audience='+offer.audience} title={offer.name}
    price={'R'+offer.price} cadence="per month" status={enabled?"Sandbox subscription testing":"Online subscription coming soon"} upcoming={!enabled}
    description={offer.summary} features={offer.highlights}>
    {enabled ? <>
      {(result.returned==='1'||result.cancelled==='1')&&<PlanNotice title="Sandbox checkout returned"><p>A browser return does not verify payment or cancellation. The test ledger must receive verified PayFast confirmation. Do not start a second payment if the first is unresolved.</p></PlanNotice>}
      {account?.user?<CommercialSandboxForm code={code} price={offer.price} property={property} organisations={organisations}/>:<Link href={'/sign-in?next='+encodeURIComponent('/plans/'+code)} className={styles.detailAction}>Sign in to test checkout</Link>}
      <PlanNotice title="Sandbox only"><p>Live subscription checkout is not yet released. Test payment records do not activate production entitlements.</p></PlanNotice>
    </>:<PlanNotice title="Payment availability">
      <p>Recurring payment and account activation checks are still in progress. You can explore the existing workspace now without subscribing. Final plan benefits and limits will be shown before purchase.</p>
    </PlanNotice>}
    <Link className={styles.detailAction} href={property ? "/business#enquire" : "https://wa.me/27697026088"}>Enquire about plan or AI access<ArrowRight size={18} aria-hidden="true"/></Link>
    <Link className={styles.detailAction} href={offer.workspace}>{offer.workspaceLabel}<ArrowRight size={18} aria-hidden="true"/></Link>
  </PlanDetailLayout>;
}
