import { getSupabaseAdmin } from '../supabaseAdmin';
import type { ProviderResponseType } from '../../types/marketplace';
import { hashOpaqueToken } from './tokens';
import { isContactAccessActive } from './contactAccessPolicy.js';
import { createProjectMediaSignedUrls } from './projectMedia';
import { buildProviderLeadAccess, parseFreeLeadLimit } from './providerLeadAccessPolicy.js';

type ProviderLeadAccess = {
  freeLeadLimit: number;
  freeLeadsUsed: number;
  freeLeadsRemaining: number;
  hasPaidAccess: boolean;
  locked: boolean;
  activePlan: {
    id?: string;
    code: string;
    type: 'subscription' | 'lead_pack';
    remaining?: number;
    qualifiedLeadsUsed?: number;
    qualifiedLeadsLimit?: number;
  } | null;
};

export interface ProviderOpportunity {
  invitationId: string;
  providerId: number;
  status: string;
  responseDeadline: string | null;
  leadAccess: ProviderLeadAccess;
  project: {
    id: string;
    title: string;
    customerDescription: string;
    aiSummary: string | null;
    likelyIssue: string | null;
    category: string;
    urgency: string;
    serviceLevel: string;
    serviceArea: string;
    preferredDate: string | null;
    estimatedMin: number | null;
    estimatedMax: number | null;
    estimateCurrency: string;
    safetyNotes: string[];
    materials: unknown[];
    media: Array<{ path: string; url?: string; type: 'image'; alt?: string; createdAt?: string }>;
    professionalInspectionRequired: boolean;
    status: string;
  };
  providerSnapshot: Record<string, unknown>;
  customerContact: {
    name: string;
    phone: string;
    email: string | null;
    location: string;
    suburb: string | null;
    city: string | null;
  } | null;
  currentResponse: {
    responseType: string;
    siteVisitFee: number | null;
    estimateMin: number | null;
    estimateMax: number | null;
    estimateCurrency: string;
    providerMessage: string | null;
    customerClarification: string | null;
    customerClarificationAt: string | null;
  } | null;
}

export interface SubmitProviderResponseInput {
  responseType: ProviderResponseType;
  arrivalWindowStart?: string | null;
  arrivalWindowEnd?: string | null;
  siteVisitFee?: number | null;
  estimateMin?: number | null;
  estimateMax?: number | null;
  estimateCurrency?: string;
  providerMessage?: string | null;
  validUntil?: string | null;
}

type InvitationTokenRow = {
  id: string;
  project_id: string;
  provider_id: number;
  status: string;
  response_deadline: string | null;
  response_token_expires_at: string | null;
  provider_snapshot: Record<string, unknown> | null;
};

type SubscriptionEntitlementRow = {
  id: string;
  plan_code: string;
  status: string;
  qualified_leads_used: number;
  qualified_leads_limit: number | null;
  starts_at: string;
  ends_at: string | null;
};

function ensureTokenActive(invitation: InvitationTokenRow): void {
  if (['cancelled', 'expired', 'failed'].includes(invitation.status)) {
    throw new Error(`This opportunity is ${invitation.status}.`);
  }

  if (
    invitation.response_token_expires_at &&
    new Date(invitation.response_token_expires_at).getTime() < Date.now()
  ) {
    throw new Error('This opportunity response link has expired.');
  }
}

async function findInvitationByToken(token: string): Promise<InvitationTokenRow | null> {
  if (!token || token.length < 20) return null;

  const supabase = getSupabaseAdmin();
  const tokenHash = hashOpaqueToken(token);
  const { data, error } = await supabase
    .from('lead_invitations')
    .select('id, project_id, provider_id, status, response_deadline, response_token_expires_at, provider_snapshot')
    .eq('response_token_hash', tokenHash)
    .maybeSingle();

  if (error) throw new Error(`Unable to load provider opportunity: ${error.message}`);
  return data as InvitationTokenRow | null;
}

async function findInvitationForProvider(
  invitationId: string,
  providerId: number,
): Promise<InvitationTokenRow | null> {
  if (!invitationId || !Number.isInteger(providerId) || providerId <= 0) return null;

  const { data, error } = await getSupabaseAdmin()
    .from('lead_invitations')
    .select('id, project_id, provider_id, status, response_deadline, response_token_expires_at, provider_snapshot')
    .eq('id', invitationId)
    .eq('provider_id', providerId)
    .maybeSingle();

  if (error) throw new Error(`Unable to load provider opportunity: ${error.message}`);
  return data as InvitationTokenRow | null;
}


export async function getProviderOpportunityHandoff(
  token: string,
  providerId: number,
): Promise<{ invitationId: string } | null> {
  const invitation = await findInvitationByToken(token);
  if (!invitation || String(invitation.provider_id) !== String(providerId)) return null;
  return { invitationId: invitation.id };
}

async function loadProviderLeadAccess(providerId: string | number, projectId: string): Promise<ProviderLeadAccess> {
  const supabase = getSupabaseAdmin();
  const providerSubjectId = String(providerId);
  const [free, entitlements, engaged] = await Promise.all([
    supabase.from('provider_lead_engagements').select('project_id', { count: 'exact', head: true }).eq('provider_id', providerSubjectId).in('credit_source', ['free','legacy']),
    supabase.from('subscription_entitlements').select('id,plan_code,status,qualified_leads_used,qualified_leads_limit,starts_at,ends_at').eq('subject_type','provider').eq('subject_id',providerSubjectId).in('status',['trial','active']).order('created_at',{ascending:false}).order('id',{ascending:false}),
    supabase.from('provider_lead_engagements').select('project_id').eq('provider_id',providerSubjectId).eq('project_id',projectId).maybeSingle(),
  ]);
  if (free.error || entitlements.error || engaged.error) throw new Error('Unable to check provider lead access. Please try again.');
  const access = buildProviderLeadAccess({usedFreeLeads:free.count ?? 0,freeLeadLimit:parseFreeLeadLimit(process.env.PROVIDER_FREE_LEAD_LIMIT),entitlements:(entitlements.data ?? []) as SubscriptionEntitlementRow[]}) as ProviderLeadAccess;
  return engaged.data ? {...access,locked:false} : access;
}

async function getProviderOpportunityFromInvitation(
  invitation: InvitationTokenRow,
): Promise<ProviderOpportunity | null> {
  const supabase = getSupabaseAdmin();
  const { data: matchData, error: matchError } = await supabase
    .from('project_matches')
    .select('provider_id, status, contact_released_at')
    .eq('project_id', invitation.project_id)
    .maybeSingle();

  if (matchError) throw new Error(`Unable to load provider selection: ${matchError.message}`);

  const selectedAndReleased = Boolean(
    matchData?.contact_released_at && String(matchData.provider_id) === String(invitation.provider_id),
  );

  // The selected provider keeps controlled access to this link after contact
  // release. Every other provider remains subject to cancellation and expiry.
  if (!selectedAndReleased) ensureTokenActive(invitation);

  const { data: projectData, error: projectError } = await supabase
    .from('projects')
    .select(
      'id, status, guest_name, guest_phone, guest_email, title, customer_description, ai_summary, likely_issue, category, urgency, service_level, location_text, suburb, city, preferred_date, estimated_min, estimated_max, estimate_currency, safety_notes, materials, media, professional_inspection_required',
    )
    .eq('id', invitation.project_id)
    .single();

  if (projectError) throw new Error(`Unable to load project brief: ${projectError.message}`);
  if (!projectData) return null;

  const { data: currentResponseData, error: currentResponseError } = await supabase
    .from('provider_responses')
    .select('response_type, site_visit_fee, estimate_min, estimate_max, estimate_currency, provider_message, customer_clarification, customer_clarification_at')
    .eq('lead_invitation_id', invitation.id)
    .maybeSingle();

  if (currentResponseError) {
    throw new Error(`Unable to load provider response: ${currentResponseError.message}`);
  }

  if (!selectedAndReleased && ['queued', 'sent', 'delivered'].includes(invitation.status)) {
    const { error: viewedError } = await supabase
      .from('lead_invitations')
      .update({ status: 'viewed', viewed_at: new Date().toISOString() })
      .eq('id', invitation.id)
      .in('status', ['queued', 'sent', 'delivered']);

    if (viewedError) {
      console.error('Unable to record provider opportunity view:', viewedError.message);
    }
  }

  const serviceArea = projectData.suburb || projectData.city || projectData.location_text;
  const customerPhone = projectData.guest_phone?.trim() || '';
  const leadAccess = selectedAndReleased
    ? {
        freeLeadLimit: parseFreeLeadLimit(process.env.PROVIDER_FREE_LEAD_LIMIT),
        freeLeadsUsed: 0,
        freeLeadsRemaining: 0,
        hasPaidAccess: true,
        locked: false,
        activePlan: null,
      }
    : await loadProviderLeadAccess(invitation.provider_id, invitation.project_id);
  const projectUnlocked = selectedAndReleased || !leadAccess.locked;
  const media = projectUnlocked
    ? await createProjectMediaSignedUrls(Array.isArray(projectData.media) ? projectData.media : [])
    : [];

  return {
    invitationId: invitation.id,
    providerId: Number(invitation.provider_id),
    status: selectedAndReleased ? 'contact_released' : invitation.status,
    responseDeadline: invitation.response_deadline,
    leadAccess,
    providerSnapshot: invitation.provider_snapshot ?? {},
    currentResponse: currentResponseData
      ? {
          responseType: currentResponseData.response_type,
          siteVisitFee: currentResponseData.site_visit_fee,
          estimateMin: currentResponseData.estimate_min,
          estimateMax: currentResponseData.estimate_max,
          estimateCurrency: currentResponseData.estimate_currency,
          providerMessage: currentResponseData.provider_message,
          customerClarification: currentResponseData.customer_clarification,
          customerClarificationAt: currentResponseData.customer_clarification_at,
        }
      : null,
    customerContact: selectedAndReleased && isContactAccessActive(projectData.status, matchData?.contact_released_at) && customerPhone
      ? {
          name: projectData.guest_name?.trim() || 'Customer',
          phone: customerPhone,
          email: projectData.guest_email?.trim() || null,
          location: projectData.location_text,
          suburb: projectData.suburb,
          city: projectData.city,
        }
      : null,
    project: {
      id: projectData.id,
      title: projectData.title,
      customerDescription: projectUnlocked ? projectData.customer_description : 'Choose a provider plan to unlock the full job brief and respond to this customer.',
      aiSummary: projectUnlocked ? projectData.ai_summary : null,
      likelyIssue: projectUnlocked ? projectData.likely_issue : null,
      category: projectData.category,
      urgency: projectData.urgency,
      serviceLevel: projectData.service_level,
      serviceArea,
      preferredDate: projectUnlocked ? projectData.preferred_date : null,
      estimatedMin: projectUnlocked ? projectData.estimated_min : null,
      estimatedMax: projectUnlocked ? projectData.estimated_max : null,
      estimateCurrency: projectData.estimate_currency,
      safetyNotes: projectUnlocked ? projectData.safety_notes ?? [] : [],
      materials: projectUnlocked ? projectData.materials ?? [] : [],
      media,
      professionalInspectionRequired: projectData.professional_inspection_required,
      status: projectData.status,
    },
  };
}

export async function getProviderOpportunity(token: string): Promise<ProviderOpportunity | null> {
  const invitation = await findInvitationByToken(token);
  if (!invitation) return null;
  return getProviderOpportunityFromInvitation(invitation);
}

export async function getProviderOpportunityForAccount(
  invitationId: string,
  providerId: number,
): Promise<ProviderOpportunity | null> {
  const invitation = await findInvitationForProvider(invitationId, providerId);
  if (!invitation) return null;
  return getProviderOpportunityFromInvitation(invitation);
}

function assertOptionalMoney(value: number | null | undefined, field: string): void {
  if (value === undefined || value === null) return;
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${field} must be a non-negative finite number.`);
  }
}

async function submitProviderResponseForInvitation(
  invitation: InvitationTokenRow,
  input: SubmitProviderResponseInput,
): Promise<{ responseId: string; projectId: string; invitationStatus: string }> {
  ensureTokenActive(invitation);

  if (!input.responseType) throw new Error('responseType is required.');
  assertOptionalMoney(input.siteVisitFee, 'siteVisitFee');
  assertOptionalMoney(input.estimateMin, 'estimateMin');
  assertOptionalMoney(input.estimateMax, 'estimateMax');

  if (
    input.estimateMin !== undefined &&
    input.estimateMin !== null &&
    input.estimateMax !== undefined &&
    input.estimateMax !== null &&
    input.estimateMin > input.estimateMax
  ) {
    throw new Error('estimateMin cannot be greater than estimateMax.');
  }

  // The service-only database function commits response, credit, invitation,
  // project status and event together. Repeated responses never debit again.
  const { data, error } = await getSupabaseAdmin().rpc('save_qualified_provider_response', {
    p_invitation_id: invitation.id,
    p_provider_id: String(invitation.provider_id),
    p_free_limit: parseFreeLeadLimit(process.env.PROVIDER_FREE_LEAD_LIMIT),
    p_response: {
      response_type: input.responseType,
      arrival_window_start: input.arrivalWindowStart ?? null,
      arrival_window_end: input.arrivalWindowEnd ?? null,
      site_visit_fee: input.siteVisitFee ?? null,
      estimate_min: input.estimateMin ?? null,
      estimate_max: input.estimateMax ?? null,
      estimate_currency: input.estimateCurrency ?? 'ZAR',
      provider_message: input.providerMessage?.trim() || null,
      valid_until: input.validUntil ?? null,
    },
  });
  if (error) throw new Error(error.message);
  if (!data?.responseId) throw new Error('Unable to save provider response.');
  return {responseId:data.responseId,projectId:data.projectId,invitationStatus:data.invitationStatus};
}

export async function submitProviderResponse(
  token: string,
  input: SubmitProviderResponseInput,
): Promise<{ responseId: string; projectId: string; invitationStatus: string }> {
  const invitation = await findInvitationByToken(token);
  if (!invitation) throw new Error('Provider opportunity not found.');
  return submitProviderResponseForInvitation(invitation, input);
}

export async function submitProviderResponseForAccount(
  invitationId: string,
  providerId: number,
  input: SubmitProviderResponseInput,
): Promise<{ responseId: string; projectId: string; invitationStatus: string }> {
  const invitation = await findInvitationForProvider(invitationId, providerId);
  if (!invitation) throw new Error('Provider opportunity not found.');
  return submitProviderResponseForInvitation(invitation, input);
}
