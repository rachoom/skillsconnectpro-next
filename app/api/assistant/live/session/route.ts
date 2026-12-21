import {commercialSandboxConfig} from '@/services/payments/commercialSandbox';
import {resolveCommercialEntitlement} from '@/services/intelligence/resolveCommercialEntitlement';
import { NextResponse } from 'next/server';
import { liveAssistantUsage, releaseAiUsage, reserveAiUsage, settleAiUsage, type UsageReservation } from '@/services/aiUsageGuard';
import { liveAssistantEnabled, liveAssistantSessionSeconds, liveAssistantSetup } from '@/services/liveAssistant';
import { enforcePublicRequestLimit } from '@/services/publicRequestGuard';
import { getAuthenticatedAccount } from '@/services/supabase/server';

export const runtime = 'nodejs';

const noStore = { 'Cache-Control': 'private, no-store' };
const unavailable = () => NextResponse.json(
  { error: 'Live voice is temporarily unavailable. You can continue with the guided assistant.' },
  { status: 503, headers: noStore },
);

export async function POST(request: Request) {
  if (!liveAssistantEnabled()) return new NextResponse(null, { status: 404 });
  let reservation: UsageReservation | null = null;

  try {
    const { user } = await getAuthenticatedAccount();
    if (!user) return NextResponse.json({ error: 'Sign in to start live voice.' }, { status: 401, headers: noStore });
    if (commercialSandboxConfig() && !await resolveCommercialEntitlement('personal')) return NextResponse.json({error:'A verified Personal Gold subscription is required for commercial sandbox voice.'},{status:403,headers:noStore});
    const limited = await enforcePublicRequestLimit(request, 'live_assistant_session', 10);
    if (limited) return limited;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return unavailable();

    const usage = await reserveAiUsage(request, liveAssistantUsage(user.id));
    if (!usage.allowed) {
      if (usage.response.status !== 429) return unavailable();
      const { code } = await usage.response.json();
      const error = code === 'AI_PLATFORM_BUDGET'
        ? 'Live voice has reached this month’s platform allowance. You can still use guided intake.'
        : 'You have used today’s live voice allowance. You can still use guided intake.';
      return NextResponse.json({ error }, { status: 429, headers: noStore });
    }
    reservation = usage.reservation;
    if (!reservation) return unavailable();

    const now = Date.now();
    const expiresAt = now + liveAssistantSessionSeconds * 1_000;
    const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(expiresAt).toISOString(),
        newSessionExpireTime: new Date(now + 60_000).toISOString(),
        bidiGenerateContentSetup: liveAssistantSetup,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
    if (!upstream.ok) {
      console.error('Live assistant token request failed.', { status: upstream.status });
      return unavailable();
    }

    const { name: token } = await upstream.json();
    if (typeof token !== 'string' || !token.startsWith('auth_tokens/')) return unavailable();

    // Browser sessions have no trusted final usage report. Charge the reserved
    // amount to the app budget at issuance rather than accepting client totals.
    await settleAiUsage(reservation, liveAssistantSetup.model, null, true);
    return NextResponse.json({ token, model: liveAssistantSetup.model, expiresAt }, { headers: noStore });
  } catch (error) {
    console.error('Live assistant session setup failed.', { name: error instanceof Error ? error.name : undefined });
    return unavailable();
  } finally {
    await releaseAiUsage(reservation);
  }
}
