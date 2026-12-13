import { NextResponse } from 'next/server';
import { getPayfastConfig, payfastSignature, secureEqualHex } from '@/services/payments/payfast';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function validateWithPayfast(rawPayload: string, validationUrl: string): Promise<boolean> {
  const response = await fetch(validationUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: rawPayload,
    cache: 'no-store',
  });
  return response.ok && (await response.text()).trim() === 'VALID';
}

export async function POST(request: Request) {
  try {
    const rawPayload = await request.text();
    const received = new URLSearchParams(rawPayload);
    const signature = received.get('signature');
    const fields: Record<string, string> = {};
    for (const [key, value] of received.entries()) if (key !== 'signature') fields[key] = value;

    const config = getPayfastConfig();
    if (fields.merchant_id !== config.merchantId) return new NextResponse('Unknown merchant', { status: 400 });
    if (!secureEqualHex(signature, payfastSignature(fields, config.passphrase))) return new NextResponse('Invalid signature', { status: 400 });
    if (!await validateWithPayfast(rawPayload, config.validateUrl)) return new NextResponse('Payment validation failed', { status: 400 });

    const paymentReference = fields.m_payment_id;
    const paymentStatus = String(fields.payment_status || '').toUpperCase();
    const processorReference = fields.pf_payment_id;
    if (!paymentReference || !processorReference) return new NextResponse('Missing payment reference', { status: 400 });

    const paidCents = Math.round(Number(fields.amount_gross) * 100);
    if (!Number.isFinite(paidCents)) return new NextResponse('Invalid payment amount', { status: 400 });

    const supabase = getSupabaseAdmin();

    const { error } = await supabase.rpc('scp_apply_verified_payment', {
      p_payment_ref: paymentReference,
      p_processor_ref: processorReference,
      p_status: paymentStatus || 'UNKNOWN',
      p_paid_cents: paidCents,
      p_payload: fields,
    });
    if (error) {
      if (error.code === '22023' || error.code === 'P0002') return new NextResponse('Invalid payment notification', { status: 400 });
      throw new Error('Unable to record and activate payment: ' + error.message);
    }

    return new NextResponse('OK', { status: 200 });
  } catch (error) {
    console.error('Payfast ITN error:', error);
    return new NextResponse('Unable to process notification', { status: 500 });
  }
}
