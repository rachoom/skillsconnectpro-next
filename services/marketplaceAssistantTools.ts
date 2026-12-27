import { POST as estimateProject } from '@/app/api/estimate/route';
import { buildBaselineQuestions, describeIntakeTitle, detectIntakeCategory, isLikelyStreetAddress } from '@/services/marketplace/intakePolicy.js';
import { previewLocalProviderMatches } from '@/services/marketplace/providerCandidates';
import { parseProjectEstimate } from '@/services/projectEstimate';
import {isAssistantIdentityQuestion,assistantIdentityReply} from '@/services/assistantIdentity.mjs';
import { assistantMatchPrompt, type AssistantAction, type AssistantToolResult, type AssistantTurn } from '@/services/marketplaceAssistant';

type Result = AssistantToolResult & Record<string, unknown>;

function prepare(description: string): Result {
  const category = detectIntakeCategory(description.replace(/\btiling\b/gi, 'tile work'));
  return {
    title: describeIntakeTitle(description, category),
    category,
    questions: buildBaselineQuestions(category, description)
      .filter(({ id }) => !(id === 'cleaning-property' && cleaningScope.test(description)) &&
        !(id === 'cleaning-condition' && cleaningType.test(description)))
      .slice(0, 3).map(({ question }) => question),
    actions: ['estimate', 'photo', 'match', 'request'],
    brief: { description },
  };
}

function providerJoin(): Result {
  return {
    title: 'Join as a service provider',
    steps: [
      'Open the provider application.',
      'Take or upload a clear photo of your business card, flyer or a handwritten note with your business, service area and contact details.',
      'Review your details and submit the application. Skills Connect Pro reviews it before activating the provider profile.',
    ],
    actions: ['join'],
  };
}

export async function runMarketplaceAssistantTool(request: Request, name: string, args: unknown) {
  if (name === 'get_provider_join_steps') return { result: providerJoin() };
  if (name !== 'prepare_service_request' && name !== 'get_project_estimate' && name !== 'find_local_providers') {
    return { result: { error: 'That tool is unavailable in the assistant.' } };
  }
  const description = (args as { description?: unknown } | null)?.description;
  if (typeof description !== 'string' || description.trim().length < 10 || description.length > 2_000) {
    return { result: { error: 'Ask for a brief description of the work.' } };
  }

  const clean = description.trim();
  if (name === 'prepare_service_request') return { result: prepare(clean) };
  if (name === 'find_local_providers') {
    const suburb = (args as { suburb?: unknown } | null)?.suburb;
    if (typeof suburb !== 'string' || suburb.trim().length < 3 || suburb.length > 80 ||
      isLikelyStreetAddress(suburb) || !/^[\p{L}\p{M} .,'’\-]+$/u.test(suburb)) {
      return { result: { error: 'Ask which suburb or town the work is in.' } };
    }
    const brief = { description: clean, suburb: suburb.trim() };
    const actions: AssistantAction[] = ['request', 'browse'];
    try {
      const matches = await previewLocalProviderMatches(clean, detectIntakeCategory(clean), brief.suburb);
      return { result: { title: 'Possible local providers', matches, brief, actions } };
    } catch {
      console.warn('[assistant] Provider shortlist lookup failed.');
      return { result: { error: 'I couldn’t check the local shortlist right now.', actions, brief } };
    }
  }

  const headers = new Headers(request.headers);
  headers.delete('content-length');
  headers.set('Content-Type', 'application/json');
  const response = await estimateProject(new Request(request.url, {
    method: 'POST', headers, body: JSON.stringify({ prompt: clean }), signal: request.signal,
  }));
  const payload = await response.json();
  const estimate = parseProjectEstimate(payload.estimate);
  const cookie = response.headers.get('set-cookie');
  if (!response.ok || !estimate) {
    return {
      cookie, result: {
        title: 'Project estimate',
        error: payload.error || 'The calculator could not finish the estimate.',
        recovery: payload,
        actions: (['AI_USAGE_LIMIT', 'AI_PHOTO_LIMIT', 'AI_PLATFORM_BUDGET'].includes(payload.code) ? ['request'] : ['estimate', 'request']) as AssistantAction[],
      },
    };
  }
  return {
    cookie, result: {
      title: 'Preliminary project estimate',
      estimate: {
        materials: estimate.materialsTotal, tools: estimate.toolsNeeded, labourHours: estimate.laborHours, notes: estimate.laborNotes,
      },
      recommendedService: estimate.recommendedService,
      questions: estimate.clarifyingQuestions.map(item => item.question),
      actions: ['estimate', 'request'] as AssistantAction[],
      brief: { description: clean },
    },
  };
}

const joinWords = /\b(join|sign\s*up|register|apply|become)\b/i;
const providerWords = /\b(provider|artisan|tradesperson|contractor|offer (?:my )?services)\b/i;
const jobWords = /\b(paint\w*|til(?:e\w*|ing)|grout|fix|repair|install|clean\w*|plumb\w*|electric\w*|leak|build\w*|renovat\w*|replac\w*|fit\w*)\b/i;
const roomSize = /\b(?:\d+(?:\.\d+)?\s*(?:m²|sqm|square metres?|[x×]|by\s+\d))/i;
const costWords = /\b(cost|estimate|how much|price|budget|quote|materials)\b/i;
const cleaningScope = /\b(?:house|home|flat|apartment|office|shop|carpets?|upholstery|rooms?)\b/i;
const cleaningType = /\b(?:routine|regular|standard|deep|move[ -](?:in|out)|after (?:building|construction))\b/i;
const tidyBrief = (text: string) => text.replace(/\bi (?:already )?told you(?: that)?[.!?]*\s*$/i, '').trim();

export function guidedMarketplaceReply(turns: AssistantTurn[]): { text: string; tool?: Result } {
  if(isAssistantIdentityQuestion(turns.at(-1)?.text))return {text:assistantIdentityReply()};
  const current = turns.at(-1)?.text || '';
  const previous = turns.filter(turn => turn.role === 'You').slice(0, -1)
    .map(turn => turn.text).filter(text => text !== assistantMatchPrompt);
  const earlier = previous.join(' ');
  if ((joinWords.test(current) && providerWords.test(current)) ||
      (providerWords.test(current) && joinWords.test(earlier) && !jobWords.test(current)) ||
      (providerWords.test(earlier) && joinWords.test(earlier) && /\b(flyer|card|handwritten|approval|review|apply)\b/i.test(current))) {
    return {
      text: 'You can apply right here. Take a photo of your business card or flyer. A handwritten note with your business name, trade, service area and contact details works too. Review your details and submit them for approval.',
      tool: providerJoin(),
    };
  }
  if (joinWords.test(current)) return { text: 'Would you like to join as a service provider, or are you looking for someone to help with a job?' };
  const previousJob = previous.findLast(text => jobWords.test(text));
  if (current === assistantMatchPrompt) {
    return {
      text: 'I can’t check matching providers in guided mode. You can review your draft or open the provider directory.',
      tool: previousJob ? { ...prepare(tidyBrief(previousJob)), actions: ['browse', 'request'] } : { actions: ['browse', 'request'] },
    };
  }
  if (/\b(browse|find|looking for)\b/i.test(current) && providerWords.test(current) && !jobWords.test(current)) {
    return { text: 'You can browse local providers now. What kind of service and which suburb should I help you with?', tool: { actions: ['browse', 'request'] } };
  }
  if (jobWords.test(current) || jobWords.test(earlier)) {
    const description = tidyBrief(jobWords.test(current) ? current : `${previousJob || ''} ${current}`).slice(0, 2_000);
    const tool = prepare(description);
    const known = `${earlier} ${current}`;
    const asked = turns.filter(turn => turn.role === 'Assistant').map(turn => turn.text.toLowerCase()).join(' ');
    const detail = roomSize.test(known);
    if (costWords.test(current)) {
      return {
        text: detail ? 'Open the project calculator to get a preliminary estimate with your measurements.'
          : 'The calculator can give you a preliminary estimate. What are the approximate dimensions of the area you want worked on?',
        tool,
      };
    }
    const knownSurface = /\b(?:floor|walls?|ceiling)\b/i.test(known);
    const questions = tool.category === 'Cleaning'
      ? [
        !cleaningScope.test(known) && 'What needs cleaning?',
        !cleaningType.test(known) && 'Do you need a regular clean or a deep clean?',
      ]
      : tool.category === 'Tiling' || tool.category === 'Painting'
        ? [
          !knownSurface && (tool.category === 'Tiling' ? 'Is it the floor or the walls you want tiled?' : 'Do you want the walls painted, the ceiling, or both?'),
          !detail && 'What are the approximate dimensions of the area?',
          ...(tool.questions as string[]).slice(1),
        ]
        : tool.questions as string[];
    const question = [...questions, 'Which suburb is the job in?', 'When would you like the work done?']
      .find(value => value && !asked.includes(value.toLowerCase()));
    const opening = tool.category === 'Cleaning' && /\b(?:whole|entire|full)\s+(?:house|home|flat|apartment)\b/i.test(known)
      ? 'Got it, you need the whole place cleaned.'
      : 'I can help you get that job ready for a local provider.';
    return { text: question ? `${opening} ${question}` : 'You can review the draft and add any details before you submit.', tool };
  }
  if (costWords.test(current)) return { text: 'What work would you like an estimate for? You can also open the project calculator and enter the details there.', tool: { actions: ['estimate'] } };
  if (/\b(?:bedroom|room|bathroom)\b/i.test(current)) return { text: 'What would you like done in that room? For example, tiling, painting, or a repair.' };
  return { text: 'I can help you find someone for a job or show you how to join as a provider. What would you like to do?' };
}
