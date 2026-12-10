import { getSupabaseAdmin } from '../supabaseAdmin';
import type { ProviderResponseType } from '../../types/marketplace';
import { hashOpaqueToken } from './tokens';
import { isContactAccessActive } from './contactAccessPolicy.js';
import { createProjectMediaSignedUrls } from './projectMedia';
import { buildProviderLeadAccess, parseFreeLeadLimit } from './providerLeadAccessPolicy.js';
import { providerPerformance } from './providerPerformance.js';
import { providerAchievements } from './providerAchievements.js';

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


export async function getRespondingProviderId(token: string): Promise<number | null> {
  const invitation = await findInvitationByToken(token);
  if (!invitation) return null;
  try { ensureTokenActive(invitation); } catch { return null; }
  if (!invitation.response_token_expires_at || Date.parse(invitation.response_token_expires_at) <= Date.now()) return null;
  const { data, error } = await getSupabaseAdmin().from('provider_responses').select('id').eq('lead_invitation_id', invitation.id).eq('provider_id', invitation.provider_id).maybeSingle();
  if (error) throw new Error('Unable to verify your reply.');
  return data ? invitation.provider_id : null;
}

export async function getProviderOpportunityHandoff(
  token: string,
  providerId: number,
): Promise<{ invitationId: string } | null> {
  const invitation = await findInvitationByToken(token);
  if (!invitation || invitation.provider_id !== providerId) return null;
  return { invitationId: invitation.id };
}

export async function loadProviderLeadAccess(
  providerId: string | number,
  currentInvitationId?: string,
): Promise<ProviderLeadAccess> {
  const supabase = getSupabaseAdmin();
  const providerSubjectId = String(providerId);
  const countQuery = supabase.from('lead_invitations').select('id', { count: 'exact', head: true }).eq('provider_id', providerId).in('status', ['sent', 'delivered', 'viewed', 'accepted']);
  const [{ count, error: countError }, { data: entitlementData, error: entitlementError }] = await Promise.all([
    currentInvitationId ? countQuery.neq('id', currentInvitationId) : countQuery,
    supabase
      .from('subscription_entitlements')
      .select('id, plan_code, status, qualified_leads_used, qualified_leads_limit, starts_at, ends_at')
      .eq('subject_type', 'provider')
      .eq('subject_id', providerSubjectId)
      .in('status', ['trial', 'active'])
      .order('created_at', { ascending: false }),
  ]);

  if (countError) throw new Error(`Unable to check provider lead access: ${countError.message}`);
  if (entitlementError) throw new Error(`Unable to check provider plan: ${entitlementError.message}`);

  return buildProviderLeadAccess({
    usedFreeLeads: count ?? 0,
    freeLeadLimit: parseFreeLeadLimit(process.env.PROVIDER_FREE_LEAD_LIMIT),
    entitlements: (entitlementData ?? []) as SubscriptionEntitlementRow[],
  }) as ProviderLeadAccess;
}

// Invitation access deliberately grants aggregate business insights only, never
// other customer records, private contact details, billing history or account ownership.
export async function getInvitationBusinessPreview(token: string) {
  const invitation = await findInvitationByToken(token);
  if (!invitation || !invitation.response_token_expires_at ||
      !Number.isFinite(Date.parse(invitation.response_token_expires_at)) ||
      Date.parse(invitation.response_token_expires_at) <= Date.now() ||
      !['sent', 'delivered', 'viewed', 'accepted', 'declined'].includes(invitation.status)) return null;
  try { ensureTokenActive(invitation); } catch { return null; }
  const db = getSupabaseAdmin();
  const providerId = invitation.provider_id;
  const { data: profile, error } = await db.from('artisans')
    .select('id,name,first_name,last_name,category,location')
    .eq('id',providerId).eq('status','active').eq('approval_status','approved').maybeSingle();
  if (error) throw error;
  if (!profile) return null;
  const now=Date.now(), since=new Date(now-90*86400000).toISOString();
  const [leadAccess, currentLeadAccess, invites, replies, jobs, response] = await Promise.all([
    loadProviderLeadAccess(providerId),
    loadProviderLeadAccess(providerId, invitation.id),
    db.from('lead_invitations').select('id,status,created_at,delivered_at,viewed_at,sent_at,response_deadline',{count:'exact'}).eq('provider_id',providerId).gte('created_at',since).limit(1000),
    db.from('provider_responses').select('lead_invitation_id,created_at',{count:'exact'}).eq('provider_id',providerId).gte('created_at',since).limit(1000),
    db.from('project_matches').select('project_id,status,selected_at,completion_reported_at',{count:'exact'}).eq('provider_id',providerId).or(`selected_at.gte.${since},completion_reported_at.gte.${since}`).limit(1000),
    db.from('provider_responses').select('id').eq('provider_id',providerId).eq('lead_invitation_id',invitation.id).maybeSingle(),
  ]);
  const ready=[invites,replies,jobs].every(r=>!r.error && r.count!==null && r.count===(r.data?.length??0));
  const performance=ready?providerPerformance(invites.data??[],replies.data??[],jobs.data??[],{since,now}):null;
  return { providerId, name:profile.name?.trim() || [profile.first_name,profile.last_name].filter(Boolean).join(' ') || 'Service provider',
    category:profile.category, location:profile.location, leadAccess, currentLeadAccess, performance,
    achievements:providerAchievements(performance), responded:!response.error && Boolean(response.data) };
}

async function consumeLeadPackCredit(access: ProviderLeadAccess): Promise<void> {
  if (access.activePlan?.type !== 'lead_pack' || !access.activePlan.id) return;

  const used = access.activePlan.qualifiedLeadsUsed ?? 0;
  const limit = access.activePlan.qualifiedLeadsLimit ?? 0;
  if (used >= limit) throw new Error('Your lead pack has no remaining credits.');

  const { data, error } = await getSupabaseAdmin()
    .from('subscription_entitlements')
    .update({ qualified_leads_used: used + 1 })
    .eq('id', access.activePlan.id)
    .eq('qualified_leads_used', used)
    .select('id')
    .maybeSingle();

  if (error) throw new Error(`Unable to use lead credit: ${error.message}`);
  if (!data) throw new Error('That lead credit was just used. Please reopen this opportunity.');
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
    matchData?.contact_released_at && matchData.provider_id === invitation.provider_id,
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
      .eq('id', invitation.id);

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
    : await loadProviderLeadAccess(invitation.provider_id, invitation.id);
  const projectUnlocked = selectedAndReleased || !leadAccess.locked;
  const media = projectUnlocked
    ? await createProjectMediaSignedUrls(Array.isArray(projectData.media) ? projectData.media : [])
    : [];

  return {
    invitationId: invitation.id,
    providerId: invitation.provider_id,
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
  const leadAccess = await loadProviderLeadAccess(invitation.provider_id, invitation.id);
  if (leadAccess.locked && input.responseType !== 'declined') {
    throw new Error('This opportunity is locked. Choose a provider plan to unlock and respond to more leads.');
  }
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

  const supabase = getSupabaseAdmin();
  const declined = input.responseType === 'declined';
  const invitationStatus = declined ? 'declined' : 'accepted';

  const { data: responseData, error: responseError } = await supabase
    .from('provider_responses')
    .upsert(
      {
        lead_invitation_id: invitation.id,
        project_id: invitation.project_id,
        provider_id: invitation.provider_id,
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
      { onConflict: 'lead_invitation_id' },
    )
    .select('id')
    .single();

  if (responseError) throw new Error(`Unable to save provider response: ${responseError.message}`);
  if (!responseData) throw new Error('Unable to save provider response: no row returned.');

  if (!declined) {
    try {
      await consumeLeadPackCredit(leadAccess);
    } catch (creditError) {
      // The provider response is already durable. Keep the customer workflow
      // intact and surface the reconciliation failure for operational follow-up.
      console.error('Provider response saved but lead-pack credit was not consumed:', creditError);
    }
  }

  const { error: invitationError } = await supabase
    .from('lead_invitations')
    .update({ status: invitationStatus })
    .eq('id', invitation.id);

  if (invitationError) {
    throw new Error(`Provider response saved but invitation update failed: ${invitationError.message}`);
  }

  if (!declined) {
    const { error: projectError } = await supabase
      .from('projects')
      .update({ status: 'responses_received' })
      .eq('id', invitation.project_id)
      .in('status', ['assessment_complete', 'matching', 'responses_received']);

    if (projectError) {
      console.error('Provider response saved but project status update failed:', projectError.message);
    }
  }

  const { error: eventError } = await supabase.from('project_status_events').insert({
    project_id: invitation.project_id,
    event_type: declined ? 'provider_declined' : 'provider_response_received',
    actor_type: 'provider',
    actor_id: String(invitation.provider_id),
    message: declined
      ? 'A provider declined the opportunity.'
      : 'A provider submitted an availability or estimate response.',
    event_data: {
      invitationId: invitation.id,
      responseId: responseData.id,
      responseType: input.responseType,
    },
  });

  if (eventError) {
    console.error('Provider response saved but timeline event failed:', eventError.message);
  }

  return {
    responseId: responseData.id,
    projectId: invitation.project_id,
    invitationStatus,
  };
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
