import { enforcePublicRequestLimit, publicRequestError, readBoundedJson } from '@/services/publicRequestGuard';
import { customerProjectUsage, readAiResponseCache, markAiAttempt, releaseAiUsage, reserveAiUsage, settleAiUsage, type UsageReservation, withAiUsageCookie, writeAiResponseCache } from '@/services/aiUsageGuard';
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

    const cacheSource = JSON.stringify({ version: 2, prompt, image: imageStr, qaHistory });
    const cachedEstimate = await readAiResponseCache<{ estimate?: string }>('estimate', cacheSource);
    const cached = parseProjectEstimate(cachedEstimate?.estimate);
    if (cached) return NextResponse.json({ estimate: JSON.stringify(cached) });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('Project estimator configuration is missing.');
      return NextResponse.json({ error: 'The AI calculator is temporarily unavailable. Please try again shortly.' }, { status: 503 });
    }

    const guarded = await reserveAiUsage(req, customerProjectUsage(Boolean(imageStr)));
    if (!guarded.allowed) return guarded.response;
    reservation = guarded.reservation;

    const contents: Array<string | { inlineData: { mimeType: string; data: string } }> = [
      `Prepare a concise preliminary estimate in South African Rand for this home-services project. Describe the estimated labour hours, tools cost and itemized materials where applicable. Use realistic quantities and unit prices, with materialsTotal equal to the sum of the item totals. State important assumptions in laborNotes. If details are incomplete use estimateType "standardized" and ask 2–4 concise project-specific multiple-choice questions, with 3–5 mutually exclusive options per question. Include “Not sure” where helpful. Use "refined" and an empty question list when details are sufficient. Recommend a local trade relevant to the project.\n\nProject description:\n${prompt}${qaContext ? `\n\nProject details and refinement context:\n${qaContext}` : ''}`,
    ];

    if (imageStr) contents.push({ inlineData: { mimeType: 'image/jpeg', data: imageStr.includes(',') ? imageStr.split(',')[1] : imageStr } });

    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 30_000 } });
    markAiAttempt(reservation, 'gemini-3.6-flash');
    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents,
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: estimateSchema,
        maxOutputTokens: 2500,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    });
    await settleAiUsage(reservation, 'gemini-3.6-flash', response);

    const estimate = parseProjectEstimate(response.text);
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
