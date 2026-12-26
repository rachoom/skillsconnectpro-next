import { AI_ROUTER_POLICY_VERSION, GOOGLE_MODELS, routeAi, withRoutingBudget } from '@/services/aiModelRouter.mjs';
import { enforcePublicRequestLimit, publicRequestError, readBoundedJson } from '@/services/publicRequestGuard';
import { customerProjectUsage, readAiResponseCache, releaseAiUsage, reserveAiUsage, settleAiUsage, type UsageReservation, withAiUsageCookie, writeAiResponseCache } from '@/services/aiUsageGuard';
import { parseProjectEstimate } from '@/services/projectEstimate';
import { NextResponse } from 'next/server';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export const maxDuration = 60;

const estimateSchema = {
  type: 'object',
  required: ['materials', 'materialsTotal', 'toolsNeeded', 'laborHours', 'laborNotes', 'recommendedService', 'estimateType', 'clarifyingQuestions'],
  properties: {
    materials: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        required: ['name', 'quantity', 'unitCost', 'total'],
        properties: {
          name: { type: 'string' },
          quantity: { type: 'string' },
          unitCost: { type: 'number', minimum: 0 },
          total: { type: 'number', minimum: 0 },
        },
      },
    },
    materialsTotal: { type: 'number', minimum: 0 },
    toolsNeeded: { type: 'number', minimum: 0 },
    laborHours: { type: 'number', minimum: 0 },
    laborNotes: { type: 'string' },
    recommendedService: { type: 'string' },
    estimateType: { type: 'string', enum: ['standardized', 'refined'] },
    clarifyingQuestions: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        required: ['question', 'options'],
        properties: {
          question: { type: 'string' },
          options: { type: 'array', minItems: 3, maxItems: 5, items: { type: 'string' } },
        },
      },
    },
  },
};

export async function POST(req: Request) {
  let reservation: UsageReservation | null = null;
  try {
    const blocked = await enforcePublicRequestLimit(req, 'estimate', 20);
    if (blocked) return blocked;

    const body = await readBoundedJson(req);
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 3000) : '';
    if (!prompt) return NextResponse.json({ error: 'Describe the work you want to estimate.' }, { status: 400 });

    const imageStr = typeof body.image === 'string' ? body.image : '';
    const qaHistory = Array.isArray(body.qaHistory) ? body.qaHistory.slice(0, 9) : [];
    const qaContext = qaHistory.flatMap((item) => {
      const question = typeof item?.question === 'string' ? item.question.trim().slice(0, 500) : '';
      const answer = typeof item?.answer === 'string' ? item.answer.trim().slice(0, 500) : '';
      return question && answer ? [`- ${question}: ${answer}`] : [];
    }).join('\n');

    const decision = routeAi('estimate', { text: prompt, hasImage: Boolean(imageStr), historyCount: qaHistory.length });
    const cacheSource = JSON.stringify({ version: 2, router: AI_ROUTER_POLICY_VERSION, model: decision.model, prompt, image: imageStr, qaHistory });
    const cachedEstimate = await readAiResponseCache<{ estimate?: string }>('estimate', cacheSource);
    const cached = parseProjectEstimate(cachedEstimate?.estimate);
    if (cached) return NextResponse.json({ estimate: JSON.stringify(cached) });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('Project estimator configuration is missing.');
      return NextResponse.json({ error: 'The AI calculator is temporarily unavailable. Please try again shortly.' }, { status: 503 });
    }

    const guarded = await reserveAiUsage(req, withRoutingBudget(customerProjectUsage(Boolean(imageStr)), decision));
    if (!guarded.allowed) return guarded.response;
    reservation = guarded.reservation;

    const contents: Array<string | { inlineData: { mimeType: string; data: string } }> = [
      `Prepare a concise preliminary estimate in South African Rand for this home-services project. Describe the estimated labour hours, tools cost and itemized materials where applicable. Use realistic quantities and unit prices, with materialsTotal equal to the sum of the item totals. State important assumptions in laborNotes. If details are incomplete use estimateType "standardized" and ask 2–4 concise project-specific multiple-choice questions, with 3–5 mutually exclusive options per question. Include “Not sure” where helpful. Use "refined" and an empty question list when details are sufficient. Recommend a local trade relevant to the project.\n\nProject description:\n${prompt}${qaContext ? `\n\nProject details and refinement context:\n${qaContext}` : ''}`,
    ];

    if (imageStr) contents.push({ inlineData: { mimeType: 'image/jpeg', data: imageStr.includes(',') ? imageStr.split(',')[1] : imageStr } });

    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 24_000 } });
    const generate = (route: typeof decision) => ai.models.generateContent({
      model: route.model,
      contents,
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: estimateSchema,
        maxOutputTokens: route.maxOutputTokens,
        thinkingConfig: { thinkingLevel: ThinkingLevel[route.thinking] },
      },
    });
    const response = await generate(decision);
    await settleAiUsage(reservation, decision.model, response);

    let estimate = parseProjectEstimate(response.text);
    // Promote only a failed bounded text estimate. A second model call must
    // obtain its own reservation and count against the same session's limits.
    if (!estimate && decision.model === GOOGLE_MODELS.standard && reservation && !req.signal.aborted) {
      const retry = routeAi('estimate', { text: prompt, qualityRetry: true });
      const headers = new Headers(req.headers);
      if (reservation.cookieValue) {
        headers.set('cookie', [headers.get('cookie'), `scp_ai_session=${reservation.cookieValue}`].filter(Boolean).join('; '));
      }
      const retryRequest = new Request(req.url, { method: 'POST', headers, signal: req.signal });
      const retryUsage = await reserveAiUsage(retryRequest, withRoutingBudget(customerProjectUsage(false), retry));
      if (retryUsage.allowed && retryUsage.reservation) {
        try {
          const upgraded = await generate(retry);
          await settleAiUsage(retryUsage.reservation, retry.model, upgraded);
          estimate = parseProjectEstimate(upgraded.text);
        } catch {
          await releaseAiUsage(retryUsage.reservation);
        }
      }
    }
    if (!estimate) {
      console.warn('Project estimator returned an incomplete response.', { finishReason: response.candidates?.[0]?.finishReason });
      return withAiUsageCookie(NextResponse.json({
        error: 'The AI couldn’t finish this estimate. Try again or continue to request service.',
        code: 'ESTIMATE_INCOMPLETE',
      }, { status: 502 }), reservation);
    }

    const result = { estimate: JSON.stringify(estimate) };
    await writeAiResponseCache('estimate', cacheSource, result);
    return withAiUsageCookie(NextResponse.json(result), reservation);
  } catch (error: unknown) {
    await releaseAiUsage(reservation);
    const invalid = publicRequestError(error);
    if (invalid) return invalid;
    console.error('Project estimate failed.', {
      name: error instanceof Error ? error.name : undefined,
      status: error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : undefined,
    });
    return NextResponse.json({ error: 'The AI calculator is temporarily unavailable. Try again shortly or continue to request service.' }, { status: 503 });
  }
}
