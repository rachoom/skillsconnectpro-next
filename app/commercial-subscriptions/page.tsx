import Link from 'next/link';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {commercialPlans,managedMaintenanceStartingCents} from '@/services/intelligence/commercialPolicy.mjs';
import {commercialSandboxConfig} from '@/services/payments/commercialSandbox';
import {CommercialPhotoControls} from './photo-controls';
import {CommercialSubscriptionControls} from './subscription-controls';
export const dynamic='force-dynamic';
const names:Record<string,string>={free:'Personal Free',basic_30:'Basic',personal_gold_monthly:'Personal Gold',project_pass_90:'Project Pass',starter_monthly:'Contractor Starter',growth_monthly:'Contractor Growth',pro_monthly:'Contractor Pro',property_essential:'Property Essential',property_gold:'Property Gold',property_executive:'Property Executive',enterprise:'Enterprise'};
export default async function CommercialSubscriptionsPage(){
 const enabled=Boolean(commercialSandboxConfig());
 const {supabase,user}=await getAuthenticatedAccount();
 const owners=enabled&&user?await supabase.from('business_memberships').select('organisation_id,business_organisations(name)').eq('user_id',user.id).eq('role','owner'):null;
 const orgs=(owners?.data??[]).map(x=>({id:String(x.organisation_id),name:String((x.business_organisations as unknown as {name?:string})?.name??'Property workspace')}));
 const db=getSupabaseAdmin;
 const own=enabled&&user?await db().from('scp_recurring_contracts').select('reference,plan_code,status,paid_through,amount_cents').eq('buyer_id',user.id).order('created_at',{ascending:false}).limit(20):null;
 return <main className="min-h-screen bg-black px-4 py-8 text-[#fff3d9]"><div className="mx-auto max-w-4xl space-y-5">
 <nav className="flex gap-4"><Link className="text-amber-300" href="/plans">← Plans</Link><Link href="/">SCP Home</Link></nav>
 <h1 className="text-3xl font-black text-yellow-400">SCP Intelligence subscriptions</h1>
 <p className="text-zinc-300">{enabled?'Sandbox only — no real money is charged.':'Approved commercial pricing. New recurring products are not available for purchase until verification is complete.'}</p>
 {!user&&enabled&&<Link href="/sign-in?next=%2Fcommercial-subscriptions" className="inline-block rounded-xl bg-yellow-400 px-4 py-3 font-bold text-black">Sign in to test checkout</Link>}
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{commercialPlans.map(p=><article key={p.code} className="rounded-2xl border border-amber-300/40 bg-zinc-900 p-4"><h2 className="font-bold text-lg">{names[p.code]??p.code}</h2><p className="mt-2 text-2xl text-amber-300 font-black">{p.code==='enterprise'?'From ':''}R{p.priceCents/100}<span className="text-sm text-zinc-300"> {p.cadence==='monthly'?'/ month':p.cadence==='pass'?'once-off':''}</span></p>
 {enabled&&user&& (p.code==='personal_gold_monthly'||p.code.startsWith('property_'))&&<CommercialSubscriptionControls plan={p.code} orgs={orgs}/>}
 </article>)}</div>
 <article className="rounded-xl border border-amber-300/40 p-4">Managed Maintenance from R{managedMaintenanceStartingCents/100} · Developer Partnership by agreement</article>
 {enabled&&user&&<CommercialPhotoControls orgs={orgs}/>}
 {own?.data?.length? <section className="space-y-3"><h2 className="text-xl font-bold text-yellow-400">Your sandbox contracts</h2>{own.data.map(x=><article key={x.reference} className="rounded-xl border border-amber-300/40 p-4"><strong>{names[x.plan_code]??x.plan_code} · {x.status}</strong><p className="text-sm">Paid through: {x.paid_through?new Date(x.paid_through).toLocaleDateString('en-ZA',{timeZone:'Africa/Johannesburg'}):'Not confirmed'}</p>{x.status==='active'||x.status==='past_due'?<CommercialSubscriptionControls reference={x.reference}/>:null}</article>)}</section>:null}
 </div></main>;
}
