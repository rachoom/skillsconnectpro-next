import { NextResponse } from 'next/server';
import { isProviderAdminRequest } from '@/services/providerAdminSession';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { readBoundedJson, publicRequestError } from '@/services/publicRequestGuard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isProviderAdminRequest(request)) return NextResponse.json({ error: 'Admin sign-in required.' }, { status: 401 });
  const db = getSupabaseAdmin();
  const [leads, requests, agreements, organisations] = await Promise.all([
    db.from('business_enquiries').select('*').order('created_at', { ascending: false }).limit(100),
    db.from('business_requests').select('id,organisation_id,title,status,priority,coordination,created_at,due_at').order('created_at', { ascending: false }).limit(100),
    db.from('business_agreements').select('amount,fee_type,state,organisation_id'),
    db.from('business_organisations').select('id,name,onboarding_status').order('created_at', { ascending: false }).limit(100),
  ]);
  if (leads.error || requests.error || agreements.error || organisations.error) return NextResponse.json({ error: 'Commercial records are unavailable.' }, { status: 503 });
  return NextResponse.json({ leads: leads.data, requests: requests.data, agreements: agreements.data, organisations: organisations.data }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!isProviderAdminRequest(request)) return NextResponse.json({ error: 'Admin sign-in required.' }, { status: 401 });
  if (request.headers.get('origin') !== new URL(request.url).origin) return NextResponse.json({ error: 'Cross-origin request.' }, { status: 403 });
  try {
    const body = await readBoundedJson(request, 2000);
    let error;
    if (body.action === 'lead_status' && typeof body.id === 'string' && ['contacted','qualified','demo_booked','pilot','closed'].includes(String(body.status))) {
      ({ error } = await getSupabaseAdmin().from('business_enquiries').update({ status: body.status }).eq('id', body.id));
    } else if (body.action === 'agreement' && typeof body.organisationId === 'string' && typeof body.label === 'string' && typeof body.amount === 'number' && Number.isFinite(body.amount) && body.amount >= 0 && ['subscription','coordination','managed','custom'].includes(String(body.feeType)) && ['proposed','invoiced','collected'].includes(String(body.state))) {
      ({ error } = await getSupabaseAdmin().from('business_agreements').insert({ organisation_id:body.organisationId, label:body.label.slice(0,160), amount:body.amount, fee_type:body.feeType, state:body.state }));
    } else return NextResponse.json({ error: 'Invalid update.' }, { status: 400 });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    const expected = publicRequestError(error);
    if (expected) return expected;
    return NextResponse.json({ error: 'Unable to update enquiry.' }, { status: 503 });
  }
}
