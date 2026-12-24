import { NextResponse } from 'next/server';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { readBoundedJson, publicRequestError } from '@/services/publicRequestGuard';
import {maintenanceContractorSelection} from '@/services/maintenanceContractorSelection.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const field = (value: unknown, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const id = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : '';

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: 'Cross-origin request.' }, { status: 403 });
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 });

  try {
    const body = await readBoundedJson(request, 12_000);
    const action = field(body.action, 40);
    const organisationId = id(body.organisationId);
    if (action !== 'create_organisation' && !organisationId) return NextResponse.json({ error: 'Select a business account.' }, { status: 400 });

    let result: { data: unknown; error: { message: string } | null };
    switch (action) {
      case 'create_organisation':
        result = await supabase.rpc('business_create', { p_name: field(body.name, 140), p_industry: field(body.industry, 100) });
        break;
      case 'add_member':
        result = await supabase.rpc('business_add_member', { p_organisation_id: organisationId, p_email: field(body.email, 254), p_role: field(body.role, 30) });
        break;
      case 'add_site':
        result = await supabase.from('business_sites').insert({ organisation_id: organisationId, name: field(body.name, 140), address: field(body.address, 300), property_type: field(body.propertyType, 60), reference: field(body.reference, 80), manager_name: field(body.managerName, 100) }).select('id').single();
        break;
      case 'update_site':
        if (!id(body.siteId)) return NextResponse.json({ error: 'Select a site.' }, { status: 400 });
        result = await supabase.from('business_sites').update({ name: field(body.name, 140), address: field(body.address, 300), property_type: field(body.propertyType, 60), reference: field(body.reference, 80), manager_name: field(body.managerName, 100) }).eq('organisation_id', organisationId).eq('id', id(body.siteId)).select('id').single();
        break;
      case 'add_contractor':
        result = await supabase.from('business_contractors').insert({ organisation_id: organisationId, display_name: field(body.name, 140), trade: field(body.trade, 80), contact_email: field(body.email, 254), contact_phone: field(body.phone, 40), private_notes: field(body.notes, 1000) }).select('id').single();
        break;
      case 'update_contractor':
        if (!id(body.contractorId)) return NextResponse.json({ error: 'Select a contractor.' }, { status: 400 });
        result = await supabase.from('business_contractors').update({ display_name: field(body.name, 140), trade: field(body.trade, 80), contact_email: field(body.email, 254), contact_phone: field(body.phone, 40), private_notes: field(body.notes, 1000) }).eq('organisation_id', organisationId).eq('id', id(body.contractorId)).select('id').single();
        break;
      case 'track_document':
        result = await supabase.rpc('business_track_document', { p_org: organisationId, p_contractor: id(body.contractorId), p_type: field(body.documentType, 40), p_expires_on: field(body.expiresOn, 20) || null });
        break;
      case 'create_request': {
        const selection=maintenanceContractorSelection(body);
        if(!selection)return NextResponse.json({error:'Choose a valid contractor or assign later.'},{status:400});
        if (!id(body.siteId)) return NextResponse.json({ error: 'Select a site.' }, { status: 400 });
        result = await supabase.rpc('business_create_request_with_contractor', { p_org: organisationId, p_site: id(body.siteId), p_title: field(body.title, 160), p_description: field(body.description, 4000), p_category: field(body.category, 80), p_priority: field(body.priority, 30), p_coordination: field(body.coordination, 30), p_due_at: field(body.dueAt, 40) || null, p_estimated_cost: field(body.estimatedCost, 30) ? Number(body.estimatedCost) : null, p_contractor:selection.contractorId,p_provider:selection.providerId });
        break;
      }
      case 'set_status':
        result = await supabase.rpc('business_set_request_status', { p_org: organisationId, p_request: id(body.requestId), p_status: field(body.status, 40) });
        break;
      case 'select_contractor': {
        const selection=maintenanceContractorSelection(body);
        if(!id(body.requestId)||!selection||(!selection.contractorId&&!selection.providerId))
          return NextResponse.json({error:'Choose a contractor for this request.'},{status:400});
        result=await supabase.rpc('business_select_request_contractor',{p_org:organisationId,p_request:id(body.requestId),p_contractor:selection.contractorId,p_provider:selection.providerId});
        break;
      }
      case 'assign_contractor':
        result = await supabase.rpc('business_assign_contractor', { p_org: organisationId, p_request: id(body.requestId), p_contractor: id(body.contractorId) });
        break;
      case 'record_quote':
        if ((typeof body.amount!=='string' && typeof body.amount!=='number') ||
            !/^\d+(?:[.]\d{1,2})?$/.test(String(body.amount).trim()) || !Number.isFinite(Number(body.amount)))
          return NextResponse.json({error:'Enter a non-negative quotation in rand with up to two decimal places.'},{status:400});
        result = await supabase.rpc('business_record_quote', { p_org: organisationId, p_request: id(body.requestId), p_contractor_name: field(body.contractorName, 140), p_amount: Number(body.amount), p_notes: field(body.notes, 2000) });
        break;
      case 'decide_quote':
        if (body.confirm !== true) return NextResponse.json({ error: 'Confirm this financial decision before continuing.' }, { status: 400 });
        result = await supabase.rpc('business_decide_quote', { p_org: organisationId, p_quote: id(body.quoteId), p_decision: field(body.decision, 30), p_confirm: true });
        break;
      case 'agreed_visit': {
        const requestId = id(body.requestId);
        const day = field(body.visitDate, 11);
        if (!requestId || !Number.isSafeInteger(body.providerId) || Number(body.providerId) < 1 ||
            body.confirm !== true || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
            !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10) !== day)
          return NextResponse.json({error:'Confirm the provider and agreed visit date.'},{status:400});
        result = await supabase.rpc('business_record_agreed_visit', {
          p_org:organisationId, p_request:requestId, p_provider:body.providerId, p_day:day, p_confirm:true,
        });
        break;
      }
      case 'record_financial':
        if (typeof body.amount!=='number'||!Number.isFinite(body.amount)||body.amount<0||Math.abs(Math.round(body.amount*100)/100-body.amount)>0.000001)
          return NextResponse.json({error:'Enter a valid total in rand and cents.'},{status:400});
        if (body.confirm !== true) return NextResponse.json({ error: 'Confirm this financial record before continuing.' }, { status: 400 });
        result = await supabase.rpc('business_record_financial', { p_org: organisationId, p_request: id(body.requestId), p_kind: field(body.kind, 20), p_amount: Number(body.amount), p_confirm: true });
        break;
      default:
        return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
    }
    if (result.error) return NextResponse.json({ error: result.error.message }, { status: 400 });
    return NextResponse.json({ ok: true, data: result.data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const expected = publicRequestError(error);
    if (expected) return expected;
    console.error('Business operation failed:', error);
    return NextResponse.json({ error: 'Unable to save this change. Please try again.' }, { status: 503 });
  }
}
