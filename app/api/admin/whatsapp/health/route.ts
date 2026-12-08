import { NextResponse } from 'next/server';
import { requireProviderAdmin } from '@/services/providerAdminSession';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { getMetaWhatsAppConfiguration } from '@/services/marketplace/metaWhatsApp';
import { getWhatsAppAutomationReadiness } from '@/services/marketplace/whatsappReadiness';
import { normaliseWhatsAppRecipient, isPlausibleWhatsAppRecipient } from '@/services/marketplace/whatsappPolicy.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function checkMeta() {
  const config = getMetaWhatsAppConfiguration('Admin WhatsApp health');
  if (!config) return { status: 'unconfigured', code: null };
  try {
    const response = await fetch(`https://graph.facebook.com/${config.graphApiVersion}/${config.phoneNumberId}?fields=id`, {
      headers: { Authorization: `Bearer ${config.accessToken}` },
      cache: 'no-store', signal: AbortSignal.timeout(8000),
    });
    const payload = await response.json().catch(() => ({})) as { id?: string; error?: { code?: number | string } };
    if (response.ok && payload.id === config.phoneNumberId) return { status: 'authenticated', code: null };
    const code = String(payload.error?.code ?? response.status);
    return { status: code === '190' || response.status === 401 ? 'authentication_failed' : 'check_failed', code };
  } catch {
    return { status: 'unreachable', code: null };
  }
}

export async function GET(request: Request) {
  try { requireProviderAdmin(request); }
  catch { return NextResponse.json({ error: 'Unauthorised.' }, { status: 401 }); }
  try {
    const db = getSupabaseAdmin();
    // First verified delivery following the December authentication incident.
    // Preserve all historical records; only reset the operational reporting window.
    const recoveryBaseline = '2026-12-08T17:38:42.000Z';
    const since = new Date(Math.max(Date.parse(recoveryBaseline), Date.now() - 7 * 86400000)).toISOString();
    const invitations = () => db.from('lead_invitations').select('id', { count: 'exact', head: true })
      .eq('delivery_provider', 'meta_cloud_api').gte('created_at', since);
    const [auth, total, accepted, delivered, failed, lastDelivery, lastFailure, lastTest, deliveredTest] = await Promise.all([
      checkMeta(),
      invitations(),
      invitations().not('external_message_id', 'is', null),
      invitations().not('delivered_at', 'is', null),
      invitations().eq('status', 'failed'),
      db.from('lead_invitations').select('delivered_at').eq('delivery_provider', 'meta_cloud_api')
        .not('delivered_at', 'is', null).order('delivered_at', { ascending: false }).limit(1).maybeSingle(),
      db.from('lead_invitation_delivery_attempts').select('error_code,updated_at')
        .eq('delivery_provider', 'meta_cloud_api').eq('status', 'failed')
        .order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      db.from('marketplace_system_delivery_tests').select('status,error_code,created_at,updated_at')
        .order('created_at', { ascending: false }).limit(1).maybeSingle(),
      db.from('marketplace_system_delivery_tests').select('updated_at')
        .in('status', ['delivered','read']).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if ([total, accepted, delivered, failed, lastDelivery, lastFailure, lastTest, deliveredTest].some(r => r.error)) {
      throw new Error('WhatsApp delivery ledger unavailable');
    }
    const readiness = getWhatsAppAutomationReadiness();
    const testConfigured = isPlausibleWhatsAppRecipient(normaliseWhatsAppRecipient(process.env.MARKETPLACE_CONTROLLED_TEST_WHATSAPP_NUMBER)) && readiness.provider.configured;
    return NextResponse.json({
      checkedAt: new Date().toISOString(), auth, since, recoveryBaseline, testConfigured,
      autoSend: readiness.provider.autoSendEnabled && readiness.provider.deliveryMode.toLowerCase() === 'automatic',
      total: total.count ?? 0, accepted: accepted.count ?? 0, delivered: delivered.count ?? 0, failed: failed.count ?? 0,
      lastDelivery: lastDelivery.data?.delivered_at ?? null,
      lastFailure: lastFailure.data ?? null, lastTest: lastTest.data ?? null,
      lastTestDelivery: deliveredTest.data?.updated_at ?? null,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'Unable to check WhatsApp health. Retry shortly.' }, { status: 503 });
  }
}
