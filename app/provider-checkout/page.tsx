import Link from 'next/link';
import { ArrowLeft, CreditCard, LockKeyhole, ShieldCheck } from 'lucide-react';
import { getProviderPlan } from '../provider-plans/planCatalog';
import { ProviderCheckoutForm } from './ProviderCheckoutForm';
import { getAuthenticatedAccount } from '@/services/supabase/server';

export default async function ProviderCheckoutPage({ searchParams }: { searchParams: Promise<{ plan?: string; provider?: string }> }) {
  const { plan: slug, provider } = await searchParams;
  const plan = slug ? getProviderPlan(slug) : undefined;
  const { supabase, user } = await getAuthenticatedAccount();
  const requestedProvider = provider && /^\d+$/.test(provider) ? provider : undefined;
  const { data: role } = user ? await supabase.from('account_roles').select('linked_artisan_id').eq('user_id', user.id).eq('role', 'artisan').eq('status', 'active').maybeSingle() : { data: null };
  const providerId = role?.linked_artisan_id ? String(role.linked_artisan_id) : undefined;
  const nextPath = `/provider-checkout?plan=${encodeURIComponent(slug || '')}${requestedProvider ? `&provider=${encodeURIComponent(requestedProvider)}` : ''}`;
  const verified = Boolean(providerId && (!requestedProvider || requestedProvider === providerId));

  return (
    <main className="min-h-screen bg-[#f8f3e5] px-4 py-8 text-[#172016] md:px-8 md:py-12"><div className="mx-auto max-w-2xl"><Link href="/plans?audience=providers" className="inline-flex items-center gap-2 text-sm font-bold text-[#685600]"><ArrowLeft size={17} /> Back to provider plans</Link><section className="mt-7 rounded-[1.8rem] border border-[#d9d0aa] bg-white p-6 shadow-xl shadow-[#302609]/10 md:p-9"><div className="flex size-12 items-center justify-center rounded-2xl bg-[#ffe28b] text-[#5e4800]"><CreditCard size={23} /></div><p className="mt-6 text-xs font-black uppercase tracking-[0.15em] text-[#806400]">Secure provider checkout</p><h1 className="mt-3 text-3xl font-black">{plan ? `${plan.name} · ${plan.price}` : 'Choose your provider access'}</h1><p className="mt-4 text-sm leading-7 text-[#53604e]">Pay securely through Payfast. Your provider access will activate automatically after Payfast verifies the payment.</p><div className="mt-7 rounded-2xl border border-[#e4d9b5] bg-[#fff9e8] p-5"><div className="flex gap-3"><LockKeyhole className="mt-0.5 shrink-0 text-[#957100]" size={19} /><div><h2 className="font-black">What happens at payment</h2><p className="mt-2 text-sm leading-6 text-[#625a42]">A secure Payfast payment creates or renews the matching provider entitlement. A browser redirect alone cannot unlock leads.</p></div></div></div><div className="mt-6 flex gap-3 rounded-2xl bg-[#17351f] p-4 text-[#f8f3e5]"><ShieldCheck className="shrink-0 text-[#ffe28b]" size={19} /><p className="text-sm leading-6">Your payment details are entered on Payfast&apos;s secure checkout, not stored by Skills Connect Pro.</p></div>{plan && !user ? <Link href={`/sign-in?next=${encodeURIComponent(nextPath)}`} className="mt-7 block rounded-xl bg-[#172016] p-4 text-center font-black text-white">Sign in to your provider account</Link> : plan && !verified ? <div className="mt-7 rounded-xl border border-[#d9d0aa] p-4"><p>Your account must be linked to the approved provider profile before purchasing. Contact support if you already have a profile.</p><Link href="/join" className="mt-3 block font-bold underline">Provider registration</Link></div> : plan ? <ProviderCheckoutForm plan={{ slug: plan.slug, name: plan.name, price: plan.price, kind: plan.kind }} providerId={providerId} /> : <Link href="/plans?audience=providers" className="mt-7 flex w-full items-center justify-center rounded-xl bg-[#172016] px-4 py-4 text-sm font-black text-white">Review provider options</Link>}</section></div></main>
  );
}
