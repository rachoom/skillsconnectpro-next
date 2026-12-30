/**
 * Explicit, read-only navigation for Thabo's conversational entry points.
 * Only these app-owned routes may be opened. Access is still checked by
 * the destination page (login, organisation membership and role).
 */
const destinations = [
  { id: 'property', label: 'Property Management workspace', href: '/business/property', matches: [
    'property management', 'property management workspace', 'property management dashboard',
    'property management app', 'property management system', 'property workspace',
  ] },
  { id: 'business', label: 'Business Suite', href: '/business/workspace', matches: [
    'business suite', 'business suit', 'business suites', 'business suite workspace',
    'business workspace', 'business command centre',
    'business command center', 'operations workspace', 'business dashboard',
  ] },
  { id: 'artisan', label: 'Service Provider workspace', href: '/artisan-business', matches: [
    'service provider workspace', 'provider workspace', 'artisan workspace', 'artisan business',
  ] },
  { id: 'projects', label: 'My Projects', href: '/my-projects', matches: [
    'my projects', 'my projects workspace', 'projects workspace', 'project dashboard',
  ] },
  { id: 'calculator', label: 'Project Estimator', href: '/estimator', matches: [
    'project estimator', 'estimate calculator', 'project calculator', 'estimator',
  ] },
  { id: 'providers', label: 'Find a Provider', href: '/browse-providers', matches: [
    'provider directory', 'service provider directory', 'find a provider', 'browse providers',
  ] },
  { id: 'requests', label: 'Request a Service', href: '/get-help', matches: [
    'request a service', 'service request form', 'get help',
  ] },
  { id: 'home', label: 'SCP homepage', href: '/', matches: [
    'home page', 'homepage', 'skills connect pro homepage', 'skills connect pro home',
  ] },
];

/**
 * @param {unknown} utterance Text typed or transcribed into the assistant.
 * @returns {{id:string,label:string,href:string}|null}
 */
export function matchAssistantNavigation(utterance, previousTurns = []) {
  if (typeof utterance !== 'string' || !utterance.trim() || utterance.length > 200) return null;
  const clean = utterance.normalize('NFKC').toLowerCase()
    .replace(/[.,!?;:’'“”"()]/g, ' ').replace(/\s+/g, ' ').trim();
  // Require a direct instruction, not an incidental mention of a workspace.
  // No inferred URLs, model-supplied routes or unapproved external destinations.
  const instruction = clean.match(
    /^(?:(?:hi|hey|hello)\s+)?(?:(?:thabo|tavo)\s+)?(?:please\s+)?(?:(?:can|could|would)\s+you\s+)?(?:please\s+)?(?:(?:i\s+(?:want|need|would like)\s+to)\s+)?(?:open(?:\s+up)?|go\s+to|take\s+me\s+to|navigate\s+(?:me\s+)?to|show\s+me|switch\s+to|launch|bring\s+up)\s+(.+)$/
  );
  let rawTarget;
  if (instruction) {
    rawTarget = instruction[1];
  } else {
    // A short correction ("the Business Suite") may answer the assistant's
    // immediately preceding navigation clarification. Do not interpret lone
    // destination names as commands outside that explicit conversation context.
    const recent = Array.isArray(previousTurns) ? previousTurns.slice(-2) : [];
    const [priorUser, priorAssistant] = recent;
    const clarification = priorAssistant?.role === 'Assistant' && typeof priorAssistant.text === 'string'
      && /clarif|did you mean|which (?:workspace|app|portal)|what do you mean/i.test(priorAssistant.text);
    const priorCommand = priorUser?.role === 'You' && typeof priorUser.text === 'string'
      && matchAssistantNavigation(priorUser.text);
    if (!clarification || !priorCommand) return null;
    rawTarget = clean;
  }
  rawTarget = rawTarget
    .replace(/(?:\s+(?:please|for me|now|right now))+$/, '')
    .trim();
  // "My Projects" is a real page name, while "my Property Management" is
  // only a polite possessive. Match the exact target before stripping articles.
  const targets = [rawTarget, rawTarget.replace(/^(?:the|my|our|a)\s+/, '')];
  const destination = destinations.find(item => targets.some(target => item.matches.includes(target)));
  return destination ? { id: destination.id, label: destination.label, href: destination.href } : null;
}

/** Map the approved destination to a typed action the chat UI can render. */
const navigationActions = Object.freeze({
  property: 'property',
  business: 'businessSuite',
  artisan: 'business',
  projects: 'projects',
  calculator: 'estimate',
  providers: 'browse',
  requests: 'request',
  home: 'home',
});

export function assistantNavigationAction(navigation) {
  return navigation && Object.hasOwn(navigationActions,navigation.id)
    ? navigationActions[navigation.id] : null;
}
