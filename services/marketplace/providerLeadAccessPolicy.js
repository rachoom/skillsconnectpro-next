import { planRand } from '../planPrices.mjs';
export const PROVIDER_SUBSCRIPTION_PLANS = [
  {
    code: 'starter_monthly',
    name: 'Starter',
    price: planRand.starter_monthly,
    cadence: 'month',
    description: 'Keep receiving local customer opportunities.',
  },
  {
    code: 'growth_monthly',
    name: 'Growth',
    price: planRand.growth_monthly,
    cadence: 'month',
    description: 'More visibility for a steadily growing service business.',
  },
  {
    code: 'pro_monthly',
    name: 'Pro',
    price: planRand.pro_monthly,
    cadence: 'month',
    description: 'Priority positioning for established providers.',
  },
];

export const PROVIDER_LEAD_PACKS = [
  { code: 'lead_pack_4', name: '4 lead credits', price: 99, credits: 4 },
  { code: 'lead_pack_10', name: '10 lead credits', price: 199, credits: 10 },
  { code: 'lead_pack_25', name: '25 lead credits', price: 399, credits: 25 },
];

export const DEFAULT_FREE_LEAD_LIMIT = 3;

export function parseFreeLeadLimit(value) {
  if (value === null || value === undefined || String(value).trim() === '') return DEFAULT_FREE_LEAD_LIMIT;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 10000 ? parsed : DEFAULT_FREE_LEAD_LIMIT;
}

export function activeEntitlement(entitlements, now = new Date()) {
  const currentTime = now.getTime();
  return (entitlements || []).find((entitlement) => {
    if (!['trial', 'active'].includes(String(entitlement.status || '').toLowerCase())) return false;
    if (entitlement.starts_at && new Date(entitlement.starts_at).getTime() > currentTime) return false;
    if (entitlement.ends_at && new Date(entitlement.ends_at).getTime() <= currentTime) return false;
    return true;
  }) || null;
}

export const SUBSCRIPTION_LEAD_LIMITS = { starter_monthly: 15, growth_monthly: 40, pro_monthly: 100 };

export function buildProviderLeadAccess({ usedFreeLeads = 0, freeLeadLimit = DEFAULT_FREE_LEAD_LIMIT, entitlements = [], now = new Date(), allocated = false } = {}) {
  const subscriptionCodes = new Set(PROVIDER_SUBSCRIPTION_PLANS.map(p => p.code));
  const packCodes = new Set(PROVIDER_LEAD_PACKS.map(p => p.code));
  const active = entitlements.filter(e => activeEntitlement([e], now));
  const limit = e => Number(e.qualified_leads_limit ?? SUBSCRIPTION_LEAD_LIMITS[e.plan_code] ?? 0);
  const remaining = e => Math.max(0, limit(e) - Number(e.qualified_leads_used || 0));
  const subscriptions = active.filter(e => subscriptionCodes.has(e.plan_code));
  const packs = active.filter(e => packCodes.has(e.plan_code));
  const subscription = subscriptions.find(e => remaining(e) > 0);
  const pack = packs.find(e => remaining(e) > 0);
  const available = subscription || pack;
  const normalisedLimit = parseFreeLeadLimit(freeLeadLimit);
  const freeLeadsUsed = Math.min(Math.max(0, usedFreeLeads), normalisedLimit);
  const freeLeadsRemaining = Math.max(0, normalisedLimit - freeLeadsUsed);
  const locked = !allocated && freeLeadsRemaining === 0 && !available;
  const expired = entitlements.some(e => subscriptionCodes.has(e.plan_code) && (e.status === 'expired' || (e.ends_at && Date.parse(e.ends_at) <= now.getTime())));
  const reason = locked ? subscriptions.length ? 'SUBSCRIPTION_LIMIT' : packs.length ? 'LEAD_PACK_LIMIT' : expired ? 'SUBSCRIPTION_EXPIRED' : 'FREE_LIMIT' : null;
  const messages = {
    FREE_LIMIT: `You've used your ${normalisedLimit} complimentary leads.`,
    SUBSCRIPTION_LIMIT: "You've reached your available monthly lead allowance.",
    LEAD_PACK_LIMIT: "You've used your available lead-pack credits.",
    SUBSCRIPTION_EXPIRED: "Your previous subscription period has ended.",
  };
  const limitMessage = reason ? messages[reason] + " Your Business Workspace and previously allocated opportunities remain available, subject to the project's normal access rules. Open Plans → Provider to compare monthly plans from R" + planRand.starter_monthly + " or open Additional lead credits for once-off packs from R99." : null;
  return {
    freeLeadLimit: normalisedLimit, freeLeadsUsed, freeLeadsRemaining, hasPaidAccess: Boolean(available), locked, allocated,
    limitReason: reason, limitMessage, subscriptionRemaining: subscriptions.reduce((n,e)=>n+remaining(e),0), packRemaining: packs.reduce((n,e)=>n+remaining(e),0),
    activePlan: available ? { id: available.id, code: available.plan_code, type: subscription ? 'subscription' : 'lead_pack', remaining: remaining(available), qualifiedLeadsUsed: Number(available.qualified_leads_used || 0), qualifiedLeadsLimit: limit(available) } : null,
  };
}
