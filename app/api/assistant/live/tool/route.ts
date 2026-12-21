import {commercialSandboxConfig} from '@/services/payments/commercialSandbox';
import {resolveCommercialEntitlement} from '@/services/intelligence/resolveCommercialEntitlement';
import { NextResponse } from 'next/server';
import { liveAssistantEnabled } from '@/services/liveAssistant';
import { runMarketplaceAssistantTool } from '@/services/marketplaceAssistantTools';
import { enforcePublicRequestLimit, publicRequestError, readBoundedJson } from '@/services/publicRequestGuard';
import { getAuthenticatedAccount } from '@/services/supabase/server';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'private, no-store' };
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers });

export async function POST(request: Request) {
  if (!liveAssistantEnabled()) return new NextResponse(null, { status: 404 });

  try {
    const { user } = await getAuthenticatedAccount();
    if (!user) return reply({ error: 'Sign in to use live voice tools.' }, 401);

    if (commercialSandboxConfig() && !await resolveCommercialEntitlement('personal')) return reply({error:'A verified Personal Gold subscription is required for commercial sandbox voice tools.'},403);
    const limited = await enforcePublicRequestLimit(request, 'live_assistant_tool', 40);
    if (limited) return limited;

    const { name, args } = await readBoundedJson(request, 8_000);
    const { result, cookie } = await runMarketplaceAssistantTool(request, String(name ?? ''), args);
    const response = reply(result);
    if (cookie) response.headers.append('Set-Cookie', cookie);
    return response;
  } catch (error) {
    return publicRequestError(error) ?? reply({ error: 'That tool is temporarily unavailable.' }, 503);
  }
}
