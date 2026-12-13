import { NextResponse } from 'next/server';
import { liveAssistantEnabled, liveAssistantTool } from '@/services/liveAssistant';
import { buildBaselineQuestions, describeIntakeTitle, detectIntakeCategory } from '@/services/marketplace/intakePolicy.js';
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

    const limited = await enforcePublicRequestLimit(request, 'live_assistant_tool', 40);
    if (limited) return limited;

    const { name, args } = await readBoundedJson(request, 8_000);
    if (name !== liveAssistantTool) return reply({ error: 'That tool is unavailable in this conversation.' }, 400);
    const description = (args as { description?: unknown } | null)?.description;
    if (typeof description !== 'string' || description.trim().length < 10 || description.length > 2_000) {
      return reply({ error: 'Ask the customer for a brief description of the work.' }, 400);
    }

    const clean = description.trim();
    const category = detectIntakeCategory(clean);
    return reply({
      title: describeIntakeTitle(clean, category),
      category,
      questions: buildBaselineQuestions(category, clean).slice(0, 3).map(({ question }) => question),
    });
  } catch (error) {
    return publicRequestError(error) ?? reply({ error: 'That tool is temporarily unavailable.' }, 503);
  }
}
