import { getSupabaseAdmin } from '../supabaseAdmin';
import { effectiveAvailability } from './providerAvailabilityPolicy.js';
import type { ProjectUrgency } from '../../types/marketplace';
import { isPlausibleWhatsAppRecipient, normaliseWhatsAppRecipient } from './whatsappPolicy.js';

export interface ProviderCandidate {
  providerId: number;
  firstName: string;
  lastName: string;
  displayName: string;
  category: string;
  location: string;
  phone: string | null;
  imageUrl: string | null;
  verified: boolean;
  rating: number | null;
  claimed: boolean;
  availabilityStatus: string;
  acceptsEmergencyJobs: boolean;
  score: number;
  scoreReasons: string[];
  alreadyInvited: boolean;
}

type ProjectCandidateRow = {
  id: string;
  title: string;
  customer_description: string | null;
  ai_summary: string | null;
  likely_issue: string | null;
  category: string;
  urgency: ProjectUrgency;
  status: string;
  location_text: string;
  suburb: string | null;
  city: string | null;
};

type ProjectMatchRow = {
  provider_id: number;
  status: string;
  contact_released_at: string | null;
};

type ArtisanRow = {
  id: number;
  name: string | null;
  first_name: string | null;
  last_name: string | null;
  category: string | null;
  location: string | null;
  phone: string | null;
  image_url: string | null;
  verified: boolean | null;
  rating: number | null;
  is_claimed: boolean | null;
  status: string | null;
  approval_status: string | null;
};

type AvailabilityRow = {
  provider_id: number;
  availability_status: string;
  available_until?: string | null;
  accepts_emergency_jobs: boolean;
  accepts_planned_work: boolean;
  service_areas: string[] | null;
  categories: string[] | null;
  last_confirmed_at: string | null;
};

type InvitationHistoryRow = {
  provider_id: number;
  status: string;
  project_id: string;
  created_at: string;
  response_deadline: string | null;
  delivered_at: string | null;
};

const ROUTING_CLOSED_PROJECT_STATUSES = new Set([
  'provider_selected',
  'contact_released',
  'in_progress',
  'completed',
  'cancelled',
  'unfulfilled',
]);

const ROUTING_CLOSED_MATCH_STATUSES = new Set([
  'selected',
  'contact_released',
  'accepted',
  'in_progress',
  'completed',
]);

const TRADE_ALIASES: Record<string, string[]> = {
  plumbing: ['plumb', 'plumber', 'plumbers', 'plumbing'],
  electrical: ['electric', 'electrician', 'electricians', 'electrical'],
  building: ['build', 'builder', 'builders', 'building', 'construction'],
  roofing: ['roof', 'roofer', 'roofers', 'roofing'],
  ceiling: ['ceiling', 'ceilings', 'ceiling installer', 'ceiling installation'],
  painting: ['paint', 'painter', 'painters', 'painting'],
  carpentry: ['carpent', 'carpenter', 'carpenters', 'carpentry'],
  tiling: ['tile', 'tiler', 'tilers', 'tiling'],
  welding: ['weld', 'welder', 'welders', 'welding'],
  cleaning: ['clean', 'cleaner', 'cleaners', 'cleaning'],
  automotive: ['auto mechanic', 'automotive', 'mechanic', 'mechanics', 'car repair'],
  appliance: ['appliance repair', 'appliances', 'fridge repair', 'refrigeration'],
  landscaping: ['landscaping', 'landscaper', 'gardening', 'garden services'],
  general: ['general contractor', 'general contractors'],
};

const GENERAL_CONSTRUCTION_ALIASES = [
  'general contractor',
  'general contractors',
  'construction',
  'builder',
  'builders',
  'building contractor',
  'renovation',
  'home improvement',
];

const CONSTRUCTION_FALLBACK_TRADES = new Set([
  'building',
  'roofing',
  'ceiling',
  'painting',
  'carpentry',
  'tiling',
  'welding',
  'general',
]);

const LOCATION_STOP_WORDS = new Set([
  'street',
  'road',
  'avenue',
  'drive',
  'lane',
  'close',
  'place',
  'unit',
  'house',
  'south',
  'africa',
]);

function normalise(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesAlias(text: string, alias: string): boolean {
  return (' ' + text + ' ').includes(' ' + normalise(alias) + ' ');
}

function findTradeSignals(value: string): Set<string> {
  const text = normalise(value);
  const signals = new Set<string>();

  for (const [trade, aliases] of Object.entries(TRADE_ALIASES)) {
    if (aliases.some((alias) => matchesAlias(text, alias))) signals.add(trade);
  }

  return signals;
}

// Use the customer's original request before generated summaries or generic labels.
export function primaryTradeSignals(project: Pick<ProjectCandidateRow, 'customer_description' | 'title' | 'category' | 'ai_summary' | 'likely_issue'>): Set<string> {
  const description = normalise(project.customer_description);
  const direct = findTradeSignals(description);
  if (/\b(?:ceiling fan|ceiling light|light fitting|db board|circuit breaker|power trip|tripping breaker|electrical socket|plug socket)\b/.test(description)) {
    direct.add('electrical');
    if (/\b(?:ceiling fan|ceiling light)\b/.test(description)) direct.delete('ceiling');
  }
  if (/\b(?:sink|toilet|geyser|burst pipe|blocked drain)\b/.test(description)) direct.add('plumbing');
  // A specific trade is more informative than a generic contractor label.
  if (direct.size > 1) direct.delete('general');
  if (direct.size) return direct;
  const category = findTradeSignals(project.category);
  const title = findTradeSignals(project.title);
  if (title.size > 1) title.delete('general');
  if (title.size && !title.has('general')) return title;
  if (category.size) return category;
  if (title.size) return title;
  return findTradeSignals([project.ai_summary, project.likely_issue].filter(Boolean).join(' '));
}

export function responseHistoryPoints(history: Pick<InvitationHistoryRow, 'status' | 'delivered_at' | 'response_deadline'>[], now = Date.now()): { points: number; observed: number; rate: number | null } {
  const answered = history.filter(item => ['accepted', 'declined'].includes(item.status)).length;
  const unanswered = history.filter(item =>
    (['delivered', 'viewed'].includes(item.status) || (item.status === 'expired' && Boolean(item.delivered_at))) &&
    Boolean(item.response_deadline) && Date.parse(item.response_deadline!) <= now
  ).length;
  const observed = answered + unanswered;
  // Neutral starting score, small bounded bonus, and no penalty for failed sends or pending replies.
  return { points: Math.round(8 * (answered + 2) / (observed + 4)), observed, rate: observed ? answered / observed : null };
}

function providerMatchesTrade(providerValues: string[], projectSignals: Set<string>): boolean {
  const values = providerValues.map(normalise).filter(Boolean);

  return [...projectSignals].some((trade) =>
    (TRADE_ALIASES[trade] ?? [trade]).some((alias) =>
      values.some((value) => matchesAlias(value, alias)),
    ),
  );
}

function isGeneralConstructionProvider(providerValues: string[]): boolean {
  const values = providerValues.map(normalise).filter(Boolean);
  return GENERAL_CONSTRUCTION_ALIASES.some((alias) =>
    values.some((value) => value.includes(alias)),
  );
}

function allowsConstructionFallback(projectSignals: Set<string>): boolean {
  return [...projectSignals].some((trade) => CONSTRUCTION_FALLBACK_TRADES.has(trade));
}

function locationTokens(value: string | null | undefined): string[] {
  return normalise(value)
    .split(' ')
    .filter(
      (token) =>
        token.length >= 4 &&
        !/^\d+$/.test(token) &&
        !LOCATION_STOP_WORDS.has(token),
    );
}

function locationMatches(project: ProjectCandidateRow, providerLocation: string, serviceAreas: string[]): boolean {
  const targets = [project.suburb, project.city, project.location_text]
    .map(normalise)
    .filter(Boolean);
  const providerValues = [providerLocation, ...serviceAreas].map(normalise).filter(Boolean);

  if (
    providerValues.some((providerValue) =>
      targets.some(
        (target) => providerValue.includes(target) || target.includes(providerValue),
      ),
    )
  ) {
    return true;
  }

  const targetTokens = new Set(targets.flatMap(locationTokens));
  return providerValues
    .flatMap(locationTokens)
    .some((token) => targetTokens.has(token));
}

function scoreCandidate(input: {
  project: ProjectCandidateRow;
  projectSignals: Set<string>;
  artisan: ArtisanRow;
  availability?: AvailabilityRow;
  recentHistory: InvitationHistoryRow[];
  alreadyInvited: boolean;
}): { eligible: boolean; score: number; reasons: string[] } {
  const { project, projectSignals, artisan, availability, recentHistory, alreadyInvited } = input;
  const availabilityStatus = effectiveAvailability(availability);
  let score = 0;
  const reasons: string[] = [];

  if (artisan.status !== 'active' || artisan.approval_status !== 'approved'
    || !isPlausibleWhatsAppRecipient(normaliseWhatsAppRecipient(artisan.phone))
    || availabilityStatus === 'unavailable'
    || (project.urgency === 'emergency' && availability?.accepts_emergency_jobs === false)
    || (['planned', 'large_project'].includes(project.urgency) && availability?.accepts_planned_work === false)) {
    return { eligible: false, score: -1000, reasons: ['Provider is not eligible for this opportunity'] };
  }

  const providerValues = [artisan.category ?? '', ...(availability?.categories ?? [])];
  const exactTradeMatch = providerMatchesTrade(providerValues, projectSignals);
  const generalConstructionMatch =
    !exactTradeMatch &&
    allowsConstructionFallback(projectSignals) &&
    isGeneralConstructionProvider(providerValues);

  if (!exactTradeMatch && !generalConstructionMatch && !alreadyInvited) {
    return { eligible: false, score: -1000, reasons: ['Unrelated trade'] };
  }

  if (exactTradeMatch) {
    // Keep direct trade specialists above general fallbacks even when other bonuses differ.
    score += 140;
    reasons.push('Exact trade match');
  } else if (generalConstructionMatch) {
    score += 35;
    reasons.push('General construction fallback');
  } else {
    score -= 60;
    reasons.push('Previously invited before trade filtering');
  }

  if (locationMatches(project, artisan.location ?? '', [])) {
    score += 35;
    reasons.push('Local provider location match');
  } else if (locationMatches(project, '', availability?.service_areas ?? [])) {
    score += 25;
    reasons.push('Declared service-area match');
  }

  if (availabilityStatus === 'available_now') {
    score += 20;
    reasons.push('Available now');
  } else if (availabilityStatus === 'available_today') {
    score += 15;
    reasons.push('Available today');
  } else if (availabilityStatus === 'available_later') {
    score += 8;
    reasons.push('Availability recorded');
  }

  if (project.urgency === 'emergency' && availability && !availability.accepts_emergency_jobs) {
    score -= 30;
    reasons.push('Does not accept emergency work');
  }

  if (
    ['planned', 'large_project'].includes(project.urgency) &&
    availability &&
    !availability.accepts_planned_work
  ) {
    score -= 20;
    reasons.push('Does not accept planned work');
  }

  if (artisan.verified) {
    score += 10;
    reasons.push('Verified profile');
  }

  if (typeof artisan.rating === 'number' && Number.isFinite(artisan.rating)) {
    score += Math.max(0, Math.min(10, artisan.rating * 2));
    if (artisan.rating >= 4) reasons.push('Strong customer rating');
  }

  const reliability = responseHistoryPoints(recentHistory);
  score += reliability.points;
  if (reliability.observed >= 3 && reliability.rate !== null && reliability.rate >= 0.7) {
    reasons.push('Responsive to past opportunities');
  }

  if (alreadyInvited) {
    score -= 100;
    reasons.push('Already invited to this project');
  }

  return { eligible: true, score, reasons };
}

export async function getProviderCandidates(projectId: string, preferredProviderId?: number | null): Promise<{
  project: ProjectCandidateRow;
  candidates: ProviderCandidate[];
  routingClosed: boolean;
  routingReason: string | null;
  selectedProviderId: number | null;
}> {
  const supabase = getSupabaseAdmin();

  const [projectResult, matchResult] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, customer_description, ai_summary, likely_issue, category, urgency, status, location_text, suburb, city')
      .eq('id', projectId)
      .single(),
    supabase
      .from('project_matches')
      .select('provider_id, status, contact_released_at')
      .eq('project_id', projectId)
      .maybeSingle(),
  ]);

  if (projectResult.error) {
    throw new Error(`Unable to load project: ${projectResult.error.message}`);
  }
  if (!projectResult.data) throw new Error('Project not found.');
  if (matchResult.error) {
    throw new Error(`Unable to check current provider selection: ${matchResult.error.message}`);
  }

  const project = projectResult.data as ProjectCandidateRow;
  const match = (matchResult.data as ProjectMatchRow | null) ?? null;
  const routingClosed =
    ROUTING_CLOSED_PROJECT_STATUSES.has(project.status) ||
    Boolean(
      match &&
      (match.contact_released_at !== null || ROUTING_CLOSED_MATCH_STATUSES.has(match.status)),
    );

  if (routingClosed) {
    return {
      project,
      candidates: [],
      routingClosed: true,
      routingReason: match?.contact_released_at
        ? 'Contact details have been released to the selected provider.'
        : 'Provider routing is closed because a provider has already been selected.',
      selectedProviderId: match?.provider_id ?? null,
    };
  }

  const candidates = await rankCandidates(project, { projectId, preferredProviderId });
  return {
    project,
    candidates,
    routingClosed: false,
    routingReason: null,
    selectedProviderId: null,
  };
}

export async function previewLocalProviderMatches(description: string, category: string, suburb: string) {
  const candidates = await rankCandidates({
    id: '', title: '', customer_description: description, ai_summary: null, likely_issue: null,
    category, urgency: 'planned', status: 'draft', location_text: suburb, suburb, city: null,
  }, { localPreview: true });
  if (candidates.length === 0) return [];

  const { supabase: publicDirectory } = await import('../supabase');
  const { data, error } = await publicDirectory.from('artisans').select('id, name, first_name, last_name, category, verified')
    .eq('status', 'active').in('id', candidates.map(candidate => candidate.providerId));
  if (error) throw new Error('Unable to check public provider profiles.');
  const publicProfiles = new Map(data?.map(profile => [profile.id, profile]));
  return candidates.flatMap(({ providerId }) => {
    const profile = publicProfiles.get(providerId);
    if (!profile) return [];
    const name = profile.name?.trim() || [profile.first_name, profile.last_name].filter(Boolean).join(' ') || 'Service provider';
    return [{ providerId, name, category: profile.category || category, verified: profile.verified === true }];
  }).slice(0, 4);
}

async function rankCandidates(
  project: ProjectCandidateRow,
  { projectId, preferredProviderId, localPreview = false }: {
    projectId?: string; preferredProviderId?: number | null; localPreview?: boolean;
  },
) {
  const supabase = getSupabaseAdmin();
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();

  const [artisanResult, availabilityResult, invitationResult] = await Promise.all([
    supabase
      .from('artisans')
      .select('id, name, first_name, last_name, category, location, phone, image_url, verified, rating, is_claimed, status, approval_status')
      .eq('status', 'active')
      .eq('approval_status', 'approved')
      .order('verified', { ascending: false })
      .order('rating', { ascending: false })
      .limit(250),
    supabase
      .from('provider_availability')
      .select('provider_id, availability_status, available_until, accepts_emergency_jobs, accepts_planned_work, service_areas, categories, last_confirmed_at'),
    supabase
      .from('lead_invitations')
      .select('provider_id, status, project_id, created_at, delivered_at, response_deadline')
      .gte('created_at', ninetyDaysAgo),
  ]);

  if (artisanResult.error) {
    throw new Error(`Unable to load artisans: ${artisanResult.error.message}`);
  }
  if (availabilityResult.error) {
    throw new Error(`Unable to load provider availability: ${availabilityResult.error.message}`);
  }
  if (invitationResult.error) {
    throw new Error(`Unable to load invitation history: ${invitationResult.error.message}`);
  }

  const artisans = (artisanResult.data ?? []) as ArtisanRow[];
  const availability = (availabilityResult.data ?? []) as AvailabilityRow[];
  const history = (invitationResult.data ?? []) as InvitationHistoryRow[];
  const availabilityByProvider = new Map(availability.map((row) => [row.provider_id, row]));
  const historyByProvider = new Map<number, InvitationHistoryRow[]>();

  for (const row of history) {
    const list = historyByProvider.get(row.provider_id) ?? [];
    list.push(row);
    historyByProvider.set(row.provider_id, list);
  }

  const projectSignals = primaryTradeSignals(project);

  if (projectSignals.size === 0) {
    const fallbackCategory = normalise(project.category);
    if (fallbackCategory) projectSignals.add(fallbackCategory);
  }

  return artisans
    .flatMap((artisan): ProviderCandidate[] => {
      const providerHistory = historyByProvider.get(artisan.id) ?? [];
      const alreadyInvited = providerHistory.some((item) => item.project_id === projectId);
      const providerAvailability = availabilityByProvider.get(artisan.id);
      const { eligible, score, reasons } = scoreCandidate({
        project,
        projectSignals,
        artisan,
        availability: providerAvailability,
        recentHistory: providerHistory.filter((item) => item.project_id !== projectId),
        alreadyInvited,
      });
      if (!eligible || (localPreview && (!reasons.includes('Exact trade match') ||
        !(reasons.includes('Local provider location match') || reasons.includes('Declared service-area match'))))) return [];

      const firstName = artisan.first_name?.trim() || 'Provider';
      const lastName = artisan.last_name?.trim() || '';

      return [{
        providerId: artisan.id,
        firstName,
        lastName,
        displayName: artisan.name?.trim() || `${firstName} ${lastName}`.trim(),
        category: artisan.category?.trim() || 'Uncategorised',
        location: artisan.location?.trim() || 'Location not supplied',
        phone: artisan.phone,
        imageUrl: artisan.image_url,
        verified: artisan.verified === true,
        rating: artisan.rating,
        claimed: artisan.is_claimed === true,
        availabilityStatus: effectiveAvailability(providerAvailability),
        acceptsEmergencyJobs: providerAvailability?.accepts_emergency_jobs ?? false,
        score,
        scoreReasons: reasons,
        alreadyInvited,
      }];
    })
    .sort((left, right) => Number(right.providerId === preferredProviderId) - Number(left.providerId === preferredProviderId)
      || right.score - left.score || left.displayName.localeCompare(right.displayName))
    .slice(0, 20);
}
