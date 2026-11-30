import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getProviderPlan } from '@/app/provider-plans/planCatalog';
import { enforcePublicRequestLimit, publicRequestError, readBoundedJson } from '@/services/publicRequestGuard';
import { getPayfastConfig, normalisePayfastFields, payfastSignature } from '@/services/payments/payfast';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { getAuthenticatedAccount } from '@/services/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Provider = { id: number; first_name: string | null; last_name: string | null; email: string | null; phone: string | null };

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || 'https://www.skillsconnectpro.co.za').replace(/\/+$/, '');
}

export async function POST(request: Request) {
  try {
    const blocked = await enforcePublicRequestLimit(request, 'payfast_checkout', 10);
    if (blocked) return blocked;
    const origin = request.headers.get('origin');
    const host = request.headers.get('host');
    let sameOrigin = false;
    try { sameOrigin = Boolean(origin && host && new URL(origin).host === host); } catch {}
    if (!sameOrigin) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
    const { supabase, user } = await getAuthenticatedAccount();
    if (!user) return NextResponse.json({ error: 'Sign in to your verified provider account before purchasing.' }, { status: 401 });
    const { data: role, error: roleError } = await supabase.from('account_roles').select('linked_artisan_id').eq('user_id', user.id).eq('role', 'artisan').eq('status', 'active').maybeSingle();
    const providerId = Number(role?.linked_artisan_id);
    if (roleError) throw new Error('Unable to verify provider identity.');
    if (!Number.isInteger(providerId) || providerId <= 0) return NextResponse.json({ error: 'An approved, linked provider profile is required. Contact support or join as a provider.' }, { status: 403 });
    const body = await readBoundedJson(request, 10_000) as Record<string, unknown>;
    if (body.providerId && Number(body.providerId) !== providerId) return NextResponse.json({ error: 'This purchase does not match your verified provider profile.' }, { status: 403 });
    const plan = getProviderPlan(String(body.plan || ''));
    if (!plan) return NextResponse.json({ error: 'Please choose a valid provider plan.' }, { status: 400 });

    const { data: providerRow, error: providerError } = await getSupabaseAdmin().from('artisans').select('id,first_name,last_name,email,phone').eq('id', providerId).maybeSingle();
    if (providerError) throw new Error('Unable to load verified provider profile.');
    const provider = providerRow as Provider | null;
    if (!provider) return NextResponse.json({ error: 'Your linked provider profile is unavailable. Contact support.' }, { status: 403 });
    const config = getPayfastConfig();
    const amount = Number(plan.price.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(amount) || amount < 5) throw new Error('This plan has an invalid payment amount.');

    const paymentReference = randomUUID();
    if (process.env.VERCEL_ENV === 'preview' && config.mode !== 'sandbox') throw new Error('Live payments are disabled on previews.');
    const baseUrl = process.env.VERCEL_ENV === 'preview' ? `https://${process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL}` : siteUrl();
    if (baseUrl === 'https://undefined') throw new Error('Preview payment return URL is not configured.');
    const fields: Record<string, string | number | boolean | undefined> = {
      merchant_id: config.merchantId, merchant_key: config.merchantKey,
      return_url: `${baseUrl}/provider-payment-result?payment=${encodeURIComponent(paymentReference)}`,
      cancel_url: `${baseUrl}/provider-payment-result?payment=${encodeURIComponent(paymentReference)}&cancelled=1`,
      notify_url: `${baseUrl}/api/payments/payfast/itn`,
      name_first: provider.first_name || 'Skills Connect', name_last: provider.last_name || 'Provider', email_address: provider.email || undefined,
      m_payment_id: paymentReference, amount: amount.toFixed(2), item_name: `Skills Connect Pro ${plan.name}`,
      item_description: plan.kind === 'subscription' ? `${plan.name} monthly provider access` : `${plan.name} once-off provider lead pack`,
      custom_str1: String(provider.id), custom_str2: plan.code, custom_str3: plan.kind, email_confirmation: 1,
    };
    // Keep recurring fields in Payfast's documented order; card selection is handled by Payfast.
    if (plan.kind === 'subscription') Object.assign(fields, {
      subscription_type: 1, recurring_amount: amount.toFixed(2), frequency: 3, cycles: 0,
    });
    const paymentFields = normalisePayfastFields(fields);
    const { error: insertError } = await getSupabaseAdmin().from('payment_transactions').insert({
      m_payment_id: paymentReference, provider_id: provider.id, plan_code: plan.code, plan_kind: plan.kind,
      amount_cents: Math.round(amount * 100), processor_status: 'INITIATED',
      metadata: { provider_name: `${provider.first_name || ''} ${provider.last_name || ''}`.trim(), payfast_mode: config.mode },
    });
    if (insertError) throw new Error(`Unable to start checkout: ${insertError.message}`);
    return NextResponse.json({ paymentUrl: config.processUrl, fields: { ...paymentFields, signature: payfastSignature(paymentFields, config.passphrase) } }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const invalid = publicRequestError(error);
    if (invalid) return invalid;
    console.error('Unable to create Payfast checkout:', error);
    return NextResponse.json({ error: 'Unable to start secure checkout. Please try again or contact support.' }, { status: 500 });
  }
}
