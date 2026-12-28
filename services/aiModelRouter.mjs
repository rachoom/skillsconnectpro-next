/**
 * Server-selected Google-only model policy. Input signals can promote a request,
 * never select an arbitrary model or bypass the usage guard.
 */
export const AI_ROUTER_POLICY_VERSION = 2;

export const GOOGLE_MODELS = Object.freeze({
  lite: 'gemini-3.5-flash-lite',
  standard: 'gemini-3.6-flash',
  reasoning: 'gemini-3.8-flash',
  live: 'models/gemini-4-live',
  speech: 'gemini-3.8-flash-tts',
});

/** @typedef {'intent'|'legacy_ai'|'card'|'estimate'|'intake'|'conversation'|'business'|'property'|'property_plan'} AiTask */
/** @typedef {{text?: string, hasImage?: boolean, historyCount?: number, floorPlan?: boolean, qualityRetry?: boolean, qualityTier?: string, multilingual?: boolean, highRisk?: boolean}} RoutingSignals */
/** @typedef {{model: string, thinking: 'MINIMAL'|'LOW'|'MEDIUM', reserveCents: number, maxOutputTokens: number, reason: string}} RouteDecision */

// Lite is restricted to a small, explicit English classification vocabulary.
// Everything else (including unfamiliar languages and mixed-language text)
// gets a full model; this is not a language detector.
const simpleTrade = /^(?:(?:i need|find me|looking for|need|find) (?:an? )?)?(?:plumber|electrician|painter|carpenter|gardener|tiler|roofer|locksmith|cleaner|handyman)[.!?]?$/i;
const straightforwardWork = /^(?:paint|clean|replace|install|repair) (?:a |an |the |\d+ )?(?:interior walls?|walls?|door|tap|light bulb|fence|window|room|tiles?)[.!?]?$/i;
const complexWork = /\b(?:structural|foundation|floor\s*plan|renovation|extension|rewir|electrical|gas|leak|waterproof|roof|solar|budget|compare|calculate|invoice|arrears|compliance|safety|urgent|multiple|diagnos|estimate|materials|cost|price)\w*\b/i;

/**
 * @param {AiTask} task
 * @param {RoutingSignals} [signals]
 * @returns {RouteDecision}
 */
export function selectAiRoute(task, { text = '', hasImage = false, historyCount = 0, floorPlan = false, qualityRetry = false, qualityTier, multilingual = false, highRisk = false } = {}) {
  const trimmed = text.trim();
  const complex = qualityRetry || hasImage || floorPlan || historyCount > 0 || trimmed.length > 180 || complexWork.test(trimmed);
  if (task === 'intent' && !complex && simpleTrade.test(trimmed)) {
    return { model: GOOGLE_MODELS.lite, thinking: 'MINIMAL', reserveCents: 15, maxOutputTokens: 160, reason: 'explicit_trade_classification' };
  }
  if ((task === 'estimate' || task === 'intake') && !complex && straightforwardWork.test(trimmed)) {
    return { model: GOOGLE_MODELS.standard, thinking: 'MINIMAL', reserveCents: 75,
      maxOutputTokens: task === 'estimate' ? 2500 : 1100, reason: 'bounded_single_trade_work' };
  }
  const reason = qualityRetry ? 'invalid_structured_output' : hasImage ? 'visual_understanding' : floorPlan ? 'floor_plan' :
    task === 'business' || task === 'property' ? 'authenticated_records' :
    complex ? 'complex_or_contextual' : 'open_ended_or_unclassified';
  switch (task) {
    case 'intent': return { model: GOOGLE_MODELS.reasoning, thinking: 'LOW', reserveCents: 100, maxOutputTokens: 1000, reason };
    case 'card': return { model: GOOGLE_MODELS.reasoning, thinking: 'LOW', reserveCents: 150, maxOutputTokens: 1400, reason };
    case 'legacy_ai': return { model: GOOGLE_MODELS.reasoning, thinking: 'LOW', reserveCents: 150, maxOutputTokens: 1800, reason };
    case 'estimate': return { model: GOOGLE_MODELS.reasoning, thinking: 'MEDIUM', reserveCents: 250, maxOutputTokens: 5000, reason };
    case 'intake': return { model: GOOGLE_MODELS.reasoning, thinking: 'MEDIUM', reserveCents: 200, maxOutputTokens: 3500, reason };
    case 'conversation': return { model: GOOGLE_MODELS.reasoning, thinking: complex ? 'MEDIUM' : 'LOW', reserveCents: 500, maxOutputTokens: complex ? 3200 : 1800, reason };
    case 'property_plan': {
      // Tier-aware policy is opt-in. Existing routes keep their current policy.
      // Premium plans receive the strongest available configured planner.
      if (qualityTier !== undefined) {
        const premium = qualityTier === 'gold' || qualityTier === 'executive';
        const deeper = premium || multilingual || highRisk || complex ||
          /\b(?:compare|across|each|and|trend|year|portfolio)\b/i.test(trimmed);
        return { model: deeper ? GOOGLE_MODELS.reasoning : GOOGLE_MODELS.standard,
          thinking: premium && (multilingual || highRisk || complex) ? 'MEDIUM' : 'LOW',
          reserveCents: deeper ? 250 : 100, maxOutputTokens: deeper ? 1000 : 640,
          reason: premium ? 'premium_property_planning' : multilingual ? 'multilingual_property_planning' :
            deeper ? 'complex_property_planning' : 'routine_property_planning' };
      }
      // One constrained classification call, not an open-ended answer or model loop.
      const deeper = complex || /\b(?:compare|across|each|and|trend|year|portfolio)\b/i.test(trimmed);
      return {model:deeper?GOOGLE_MODELS.reasoning:GOOGLE_MODELS.standard,thinking:'LOW',reserveCents:deeper?250:100,maxOutputTokens:deeper?1000:640,reason:deeper?'bounded_multi_tool_plan':'bounded_property_plan'};
    }
    case 'business':
    case 'property': return { model: GOOGLE_MODELS.reasoning, thinking: 'MEDIUM', reserveCents: 250, maxOutputTokens: 3000, reason };
    default: throw new Error('Unsupported AI task.');
  }
}

/**
 * Retain existing session and image limits; reserve more for stronger models.
 * Never reserve less than the feature's previous reservation.
 * @template {{reserveCents: number}} T
 * @param {T} profile
 * @param {RouteDecision} decision
 * @returns {T}
 */
export function withRoutingBudget(profile, decision) {
  return { ...profile, reserveCents: Math.max(profile.reserveCents, decision.reserveCents) };
}

/** @param {AiTask} task @param {RoutingSignals} [signals] */
export function routeAi(task, signals) {
  const decision = selectAiRoute(task, signals);
  console.info('[ai-router]', { policy: AI_ROUTER_POLICY_VERSION, task, model: decision.model, reason: decision.reason, thinking: decision.thinking });
  return decision;
}

