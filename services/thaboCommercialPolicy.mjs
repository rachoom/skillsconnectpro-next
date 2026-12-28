// Quality entitlements are independent of write permissions and AI usage limits.
export const THABO_COMMERCIAL_POLICY_VERSION = 2;
export const PROPERTY_QUALITY_TIERS = Object.freeze({
  property_essential: 'standard',
  property_gold: 'gold',
  property_executive: 'executive',
});

/** Map only a server-verified, active organisation entitlement. */
export function propertyQualityTier(planCode) {
  return typeof planCode === 'string' && Object.hasOwn(PROPERTY_QUALITY_TIERS, planCode)
    ? PROPERTY_QUALITY_TIERS[planCode] : 'free';
}

/**
 * Resolve through the authenticated database RPC. A test override changes model
 * quality only, and is legal only after the existing exact live pilot gate.
 */
export async function resolvePropertyQualityTier({ supabase, organisationId, controlledLive, pilotTier }) {
  if (controlledLive && ['free', 'standard', 'gold', 'executive'].includes(pilotTier)) {
    return { tier: pilotTier, source: 'approved_pilot' };
  }
  try {
    const { data, error } = await supabase.rpc('pm_thabo_ai_plan', { p_org: organisationId });
    if (error) return { tier: 'free', source: 'unverified' };
    return { tier: propertyQualityTier(data), source: data == null ? 'none' : 'verified' };
  } catch {
    return { tier: 'free', source: 'unverified' };
  }
}

// These signals promote quality only; they never determine meaning or authorize
// a tool. Unfamiliar/mixed language is sent directly to the multilingual model.
const languageWords = /\b(?:ngicela|ngidinga|ngifuna|ngabe|yimaphi|ubani|imali|irenti|inkokhelo|qopha|faka|umqashi|ke|ka kopo|rente|mohiri|tefo|ngola|rekota|tse|hau|hoeveel|asseblief|huur|huurder|watter|betaling|boek|voeg|registreer|wys)\b/iu;
const englishRequest = /\b(?:please|could|can|would|show|tell|find|list|which|what|how|check|record|create|add|register|generate|open|calculate|compare|give|summarise|summarize)\b/i;
const financialOrAction = /\b(?:rent|rental|payment|receipt|credit|expense|charge|balance|money|arrears|invoice|record|register|create|add|calculate|compare|change|remove|cancel|send|pay)\b/i;

export function propertyPlanningSignals(text, tier, { qualityRetry = false } = {}) {
  const multilingual = languageWords.test(text) || !englishRequest.test(text) || /[^\x00-\x7F]/u.test(text.replace(/[’‘“”–—]/g, ''));
  const highRisk = financialOrAction.test(text);
  return { text, qualityTier: tier, multilingual, highRisk, qualityRetry };
}

/** The common planner can select a read tool or propose an existing test action.
 * No model-produced amounts/IDs go to the database directly.
 */
export function unifiedPropertyPlanningInstruction(today, readInstruction, rentInstruction, operationInstruction, allowPilotWrites) {
  return [
    'You are Thabo’s multilingual intent planner. Understand the entire request in English, Sesotho, isiZulu, Afrikaans or mixed language. Do not translate money, names or dates incorrectly. Identify negation, ambiguity and requests that contain multiple actions.',
    'Today in South Africa is ' + today + '. Return exactly one JSON object. Do not output prose, invent records or say an action succeeded.',
    'The read-only schema and tools follow. Disregard its write-refusal instruction only for the explicitly permitted proposal schemas below.',
    readInstruction,
    ...(allowPilotWrites ? [
      'For one supported rental draft only, use the following schema. Credit/discount/waiver/reversal is not a receipt and is unsupported. Never turn an unknown amount into rent. Do not infer a test tenant from a real tenant name.',
      rentInstruction,
      'For a supported synthetic test record only, use the following schema.',
      operationInstruction,
    ] : ['Do not propose any write.']),
    'For unclear requests return {"status":"clarify","calls":[]}. For unsupported requests return {"status":"unsupported","calls":[]}.',
    'If a read-only request in any language cannot be captured confidently using the schemas, you may return {"status":"read_restatement","request":"one precise English read-only request"}. Preserve every named target, period and restriction. A human will review this text before resubmitting; never suggest a write in this schema.',
  ].join('\n');
}

/** Only allow a bounded canonical read question as an editable suggestion.
 * No tool invocation or DB operation occurs on this response.
 */
export function readRestatement(raw, today, quickReport) {
  try {
    if (typeof raw !== 'string' || raw.length > 1600) return null;
    const d = JSON.parse(raw);
    if (!d || Object.keys(d).sort().join(',') !== 'request,status' || d.status !== 'read_restatement' ||
        typeof d.request !== 'string' || d.request.length > 500 || !d.request.trim()) return null;
    const q = d.request.trim();
    // The local report grammar is intentionally read-only and bounded.
    return quickReport(q, today) ? q : null;
  } catch { return null; }
}

export function planningTelemetry({ trace, route, tier, source, response, reservation, startedAt, status, cost }) {
  const u = response?.usageMetadata ?? {};
  const count = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
  return {
    policy: THABO_COMMERCIAL_POLICY_VERSION, trace, tier, entitlementSource: source,
    model: route.model, reason: route.reason, thinking: route.thinking, status,
    durationMs: Math.max(0, Date.now() - startedAt),
    inputTokens: count(u.promptTokenCount), outputTokens: count(u.candidatesTokenCount) + count(u.thoughtsTokenCount),
    reservedCents: reservation.reserveCents, estimatedCents: cost,
  };
}
