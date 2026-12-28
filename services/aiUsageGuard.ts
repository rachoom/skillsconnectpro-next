import { createHmac, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { aiAllowanceNotice } from './planRecovery.mjs';
import { getSupabaseAdmin } from './supabaseAdmin';

const SESSION_COOKIE = 'scp_ai_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

type UsageProfile = {
  kind: 'customer_project' | 'provider_onboarding' | 'quick_intent' | 'live_assistant' | 'assistant_chat' | 'assistant_transcription' | 'assistant_speech';
  hasImage: boolean;
  reserveCents: number;
  sessionLimit: number;
  imageLimit: number;
  windowSeconds: number;
  accountId?: string;
};

export type UsageReservation = {
  id: string;
  cookieValue?: string;
  reserveCents: number;
  settled: boolean;
};

type GuardResult =
  | { allowed: true; reservation: UsageReservation | null }
  | { allowed: false; response: NextResponse };

function guardEnabled() {
  return process.env.NODE_ENV === 'production' || process.env.AI_USAGE_GUARD_ENABLED !== 'false';
}

function serverSecret() {
  return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

function hash(value: string) {
  const secret = serverSecret();
  if (!secret) throw new Error('AI usage guard configuration is missing.');
  return createHmac('sha256', secret).update(value).digest('hex');
}

function clientIp(request: Request) {
  return request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')?.trim()
    || 'unknown';
}

function getSession(request: Request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  if (match?.[1] && /^[a-zA-Z0-9_-]{32,128}$/.test(match[1])) {
    return { value: match[1], isNew: false };
  }
  return { value: randomBytes(32).toString('base64url'), isNew: true };
}

function budgetCents() {
  const value = Number(process.env.AI_MONTHLY_BUDGET_CENTS || 50_000);
  return Number.isFinite(value) ? Math.max(100, Math.min(50_000, Math.round(value))) : 50_000;
}

function unavailableMigrationError(error: { code?: string; message?: string } | null) {
  return error?.code === 'PGRST202' || error?.code === '42883'
    || /reserve_ai_usage|function.*does not exist/i.test(error?.message || '');
}

function unavailableCacheError(error: { code?: string; message?: string } | null) {
  return error?.code === '42P01' || error?.code === 'PGRST205'
    || /ai_response_cache|relation.*does not exist/i.test(error?.message || '');
}

function cacheKey(kind: string, source: string) {
  return hash(`ai-cache:${kind}:${source}`);
}

/** Short-lived, server-only cache for duplicate form submissions. */
export async function readAiResponseCache<T>(kind: string, source: string): Promise<T | null> {
  if (process.env.AI_RESPONSE_CACHE_ENABLED === 'false') return null;
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('ai_response_cache')
      .select('response')
      .eq('key_hash', cacheKey(kind, source))
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (error) {
      if (!unavailableCacheError(error)) console.error('AI response cache lookup failed:', error.message);
      return null;
    }
    return (data as { response?: T } | null)?.response ?? null;
  } catch (error) {
    console.error('AI response cache lookup failed:', error);
    return null;
  }
}

export async function writeAiResponseCache(kind: string, source: string, response: unknown, ttlSeconds = 900) {
  if (process.env.AI_RESPONSE_CACHE_ENABLED === 'false') return;
  try {
    const { error } = await getSupabaseAdmin().from('ai_response_cache').upsert({
      key_hash: cacheKey(kind, source),
      response,
      expires_at: new Date(Date.now() + Math.max(60, Math.min(ttlSeconds, 3_600)) * 1_000).toISOString(),
    });
    if (error && !unavailableCacheError(error)) console.error('AI response cache write failed:', error.message);
  } catch (error) {
    console.error('AI response cache write failed:', error);
  }
}

/**
 * Reserves a small portion of the monthly AI budget before a Gemini call. The
 * database function makes the check atomic across Vercel instances; the
 * reservation is settled with actual token usage or released on failure.
 */
export async function reserveAiUsage(request: Request, profile: UsageProfile): Promise<GuardResult> {
  if (!guardEnabled()) return { allowed: true, reservation: null };

  try {
    const session = getSession(request);
    const { data, error } = await getSupabaseAdmin().rpc('reserve_ai_usage', {
      p_session_hash: hash(profile.accountId ? `live-assistant:${profile.accountId}` : session.value),
      p_ip_hash: hash(clientIp(request)),
      p_usage_kind: profile.kind,
      p_has_image: profile.hasImage,
      p_session_limit: profile.sessionLimit,
      p_image_limit: profile.imageLimit,
      p_window_seconds: profile.windowSeconds,
      p_monthly_budget_cents: budgetCents(),
      p_reserve_cents: profile.reserveCents,
    });

    if (error) {
      // A provider call must not bypass the platform ceiling if the ledger is missing.
      if (unavailableMigrationError(error)) {
        console.warn('AI usage guard migration has not been applied yet.');
      }
      console.error('AI usage reservation failed:', error.message);
      return { allowed: false, response: NextResponse.json(
        { error: 'AI service is temporarily unavailable. Please try again shortly.' },
        { status: 503 },
      ) };
    }

    const result = data as { allowed?: boolean; reason?: string; reservation_id?: string } | null;
    if (!result?.allowed || !result.reservation_id) {
      const notice = aiAllowanceNotice(result?.reason, profile, request.url);
      return { allowed: false, response: NextResponse.json(notice, { status: notice.code === 'AI_UNAVAILABLE' ? 503 : 429 }) };
    }

    return {
      allowed: true,
      reservation: {
        id: result.reservation_id,
        cookieValue: session.isNew ? session.value : undefined,
        reserveCents: profile.reserveCents,
        settled: false,
      },
    };
  } catch (error) {
    console.error('AI usage guard is unavailable:', error);
    return { allowed: false, response: NextResponse.json(
      { error: 'AI service is temporarily unavailable. Please try again shortly.' },
      { status: 503 },
    ) };
  }
}

function tokensFrom(response: unknown) {
  const responseRecord = response && typeof response === 'object'
    ? response as Record<string, unknown>
    : {};
  const usage = responseRecord.usageMetadata && typeof responseRecord.usageMetadata === 'object'
    ? responseRecord.usageMetadata as Record<string, unknown>
    : {};
  const valid = (n: unknown): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 2147483647;
  const input = usage.promptTokenCount;
  const generated = usage.candidatesTokenCount;
  const thoughts = usage.thoughtsTokenCount === undefined ? 0 : usage.thoughtsTokenCount;
  const total = usage.totalTokenCount;
  // A lone total cannot safely be priced as cheaper input tokens.
  if (!valid(input) || !input || !valid(generated) || !valid(thoughts) || !valid(generated + thoughts)
      || (total !== undefined && (!valid(total) || total !== input + generated + thoughts))) {
    return { input: 0, output: 0 };
  }
  return { input, output: generated + thoughts };
}

export function estimatedCents(model: string, response: unknown, maximum: number) {
  const pricePerMillionUsd = model === 'gemini-3.8-flash-tts'
    ? { input: 1, output: 18 } // conservative January 2027 standard rate
    : model.includes('flash-lite')
    ? { input: 0.30, output: 2.50 }
    : model === 'gemini-3.8-flash'
      // Use the standard rate from January 2027 for conservative budget accounting.
      ? { input: 1.50, output: 7.50 }
      : { input: 0.75, output: 3.75 };
  const zarPerUsd = Number(process.env.AI_COST_ZAR_PER_USD || 20);
  const { input, output } = tokensFrom(response);
  const cents = Math.ceil(((input * pricePerMillionUsd.input + output * pricePerMillionUsd.output) / 1_000_000)
    * (Number.isFinite(zarPerUsd) && zarPerUsd > 0 ? zarPerUsd : 20) * 100);
  return { cents: input || output ? Math.max(1, cents) : maximum, input, output };
}

export async function settleAiUsage(
  reservation: UsageReservation | null, model: string, response: unknown, useReservedAmount = false,
) {
  // Claim once before awaiting. Failed or uncertain settlement must never
  // release a potentially billable reservation or trigger another model call.
  if (!reservation || reservation.settled) return false;
  reservation.settled = true;
  const amount = estimatedCents(model, response, reservation.reserveCents);
  try {
    const { data, error } = await getSupabaseAdmin().rpc('settle_ai_usage', {
      p_reservation_id: reservation.id,
      p_settled_cents: useReservedAmount ? reservation.reserveCents : amount.cents,
      p_input_tokens: amount.input,
      p_output_tokens: amount.output,
      p_model: model,
    });
    if (!error && data === true) return true;
  } catch {
    // Do not log RPC payloads or provider details.
  }
  console.error('AI usage settlement unverified', { reservationId: reservation.id });
  return false;
}

export async function releaseAiUsage(reservation: UsageReservation | null) {
  if (!reservation || reservation.settled) return;
  reservation.settled = true;
  try {
    const { error } = await getSupabaseAdmin().rpc('release_ai_usage', { p_reservation_id: reservation.id });
    if (error && !unavailableMigrationError(error)) console.error('AI usage release failed:', error.message);
  } catch (error) {
    console.error('AI usage release failed:', error);
  }
}

export async function linkAiUsageToProject(request: Request, projectId: string) {
  if (!guardEnabled() || !projectId) return;
  try {
    const session = getSession(request);
    const { error } = await getSupabaseAdmin().rpc('link_ai_usage_to_project', {
      p_session_hash: hash(session.value),
      p_project_id: projectId,
    });
    if (error && !unavailableMigrationError(error)) console.error('AI usage project-link failed:', error.message);
  } catch (error) {
    console.error('AI usage project-link failed:', error);
  }
}

export function withAiUsageCookie(response: NextResponse, reservation: UsageReservation | null) {
  if (reservation?.cookieValue) {
    response.cookies.set(SESSION_COOKIE, reservation.cookieValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
  }
  return response;
}

export const customerProjectUsage = (hasImage: boolean): UsageProfile => ({
  kind: 'customer_project',
  hasImage,
  reserveCents: hasImage ? 100 : 50,
  sessionLimit: 4,
  imageLimit: 1,
  windowSeconds: 60 * 60 * 24 * 7,
});

export const quickIntentUsage = (hasImage: boolean): UsageProfile => ({
  kind: 'quick_intent',
  hasImage,
  reserveCents: hasImage ? 25 : 10,
  sessionLimit: 4,
  imageLimit: 1,
  windowSeconds: 60 * 60 * 24 * 7,
});

export const providerOnboardingUsage = (): UsageProfile => ({
  kind: 'provider_onboarding',
  hasImage: true,
  reserveCents: 25,
  sessionLimit: 5,
  imageLimit: 5,
  windowSeconds: 60 * 60 * 24,
});

export const liveAssistantUsage = (accountId: string): UsageProfile => ({
  kind: 'live_assistant',
  hasImage: false,
  reserveCents: 300,
  sessionLimit: 3,
  imageLimit: 0,
  windowSeconds: 60 * 60 * 24,
  accountId,
});

export const assistantChatUsage = (hasImage = false): UsageProfile => ({
  kind: 'assistant_chat',
  hasImage,
  reserveCents: hasImage ? 80 : 30,
  sessionLimit: 30,
  imageLimit: 3,
  windowSeconds: 60 * 60 * 24,
});

// Voice has separate per-session quotas, but shares the atomic monthly platform allowance.
export const assistantVoiceUsage = (kind: 'assistant_transcription' | 'assistant_speech'): UsageProfile => ({
  kind, hasImage: false, reserveCents: kind === 'assistant_speech' ? 300 : 150,
  sessionLimit: 15, imageLimit: 0, windowSeconds: 60 * 60 * 24,
});
