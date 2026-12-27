// Recovery guidance is separate from billing and enforcement. Never imply that
// buying a current plan or marketplace lead pack replenishes the fixed AI quota.
const links = {
  property: [{ href: '/plans?audience=property#property', label: 'Compare property plans' }, { href: '/business#enquire', label: 'Enquire about more AI access' }],
  business: [{ href: '/business#enquire', label: 'Discuss business plans and AI access' }],
  providers: [{ href: '/plans?audience=providers#providers', label: 'Compare provider plans' }, { href: 'https://wa.me/27697026088', label: 'Enquire about more AI access' }],
  homeowners: [{ href: '/plans?audience=homeowners#homeowners', label: 'Compare homeowner plans' }, { href: 'https://wa.me/27697026088', label: 'Enquire about more AI access' }],
};
const fallback = {
  property: 'Use your property workspace forms or try a supported local Thabo command that does not require live AI.',
  business: 'Continue using your business records and workspace controls.',
  providers: 'Continue using your provider workspace, profile and existing opportunity tools.',
  homeowners: 'Continue with your written details and the guided project tools.',
};
const directions = {
  property: 'Open Plans → Property or contact SCP about additional AI access.',
  business: 'Open Business → Talk to our team to discuss additional AI access.',
  providers: 'Open Plans → Provider or contact SCP about additional AI access.',
  homeowners: 'Open Plans → Homeowner or contact SCP about additional AI access.',
};

/** Display context only; never changes the identity, quota or permission checks. */
export function aiRecoveryAudience(requestUrl, kind) {
  const url = new URL(requestUrl);
  if (url.pathname.startsWith('/api/business/property/')) return 'property';
  if (url.pathname.startsWith('/api/business/')) return 'business';
  if (kind === 'provider_onboarding') return 'providers';
  if (url.pathname.startsWith('/api/assistant/') && url.searchParams.get('audience') === 'providers') return 'providers';
  return 'homeowners';
}

export function aiAllowanceNotice(reason, profile, requestUrl) {
  const audience = aiRecoveryAudience(requestUrl, profile.kind);
  const name = audience === 'property' ? 'Thabo Property Management' : audience === 'business' ? 'Thabo Business' : audience === 'providers' ? 'provider AI' : 'AI';
  const voice = ['live_assistant', 'assistant_transcription', 'assistant_speech'].includes(profile.kind);
  const continueText = voice ? 'You can still type your request or read existing replies.' : (audience === 'property' ? 'No rental entries were confirmed by this request. ' : '') + fallback[audience];
  if (reason === 'monthly_budget') return {
    code: 'AI_PLATFORM_BUDGET',
    error: 'Live AI has reached SCP’s shared monthly budget. Try again after the monthly budget resets or when service resumes. A plan purchase cannot lift this platform limit. ' + continueText,
  };
  if (reason !== 'session_limit' && reason !== 'photo_limit') return {
    code: 'AI_UNAVAILABLE', error: 'Live AI is temporarily unavailable. ' + continueText,
  };
  const limit = reason === 'photo_limit' ? 'photo-analysis' : voice ? 'voice' : 'usage';
  const window = profile.windowSeconds >= 7 * 86400 ? 'rolling 7-day' : 'rolling 24-hour';
  return {
    code: reason === 'photo_limit' ? 'AI_PHOTO_LIMIT' : 'AI_USAGE_LIMIT',
    error: `You’ve reached your current ${name} ${limit} allowance. Try again as your ${window} allowance becomes available. ${continueText} ${directions[audience]} AI credit top-ups are not available online yet; buying a current plan does not reset this AI limit.`,
    recovery: audience,
  };
}

/** Only link to known commercial destinations for genuine per-user AI limits.
 * @returns {{href: string, label: string}[]}
 */
export function planRecoveryLinks(payload) {
  if (!payload || !['AI_USAGE_LIMIT', 'AI_PHOTO_LIMIT'].includes(payload.code)) return [];
  return Object.hasOwn(links, payload.recovery) ? links[payload.recovery] : [];
}
