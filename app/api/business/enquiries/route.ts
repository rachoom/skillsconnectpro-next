import { NextResponse } from 'next/server';
import { enforcePublicRequestLimit, publicRequestError, readBoundedJson } from '@/services/publicRequestGuard';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const value = (v: unknown, length: number) => typeof v === 'string' ? v.trim().slice(0, length) : '';

export async function POST(request: Request) {
  const blocked = await enforcePublicRequestLimit(request, 'business_enquiry', 4, 3600);
  if (blocked) return blocked;
  try {
    const body = await readBoundedJson(request, 8_000);
    if (body.website) return NextResponse.json({ ok: true }); // bot trap
    const company_name = value(body.companyName, 140);
    const contact_name = value(body.contactName, 100);
    const email = value(body.email, 254);
    const phone = value(body.phone, 40);
    const enquiry_type = body.enquiryType === 'founding_partner' ? 'founding_partner' : 'demo';
    if (company_name.length < 2 || contact_name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (!phone && enquiry_type === 'founding_partner')) {
      return NextResponse.json({ error: 'Enter your company, contact name and a valid email. Founding partner enquiries also need a phone number.' }, { status: 400 });
    }
    const { error } = await getSupabaseAdmin().from('business_enquiries').insert({
      company_name, contact_name, email, phone, enquiry_type,
      industry: value(body.industry, 100), property_count: value(body.propertyCount, 50),
      monthly_volume: value(body.monthlyVolume, 50), current_process: value(body.currentProcess, 1000),
      challenges: value(body.challenges, 1500), outsourcing_interest: value(body.outsourcingInterest, 1000),
    });
    if (error) throw error;
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    const expected = publicRequestError(error);
    if (expected) return expected;
    console.error('Business enquiry failed:', error);
    return NextResponse.json({ error: 'We could not send your enquiry just now. Please try again.' }, { status: 503 });
  }
}
