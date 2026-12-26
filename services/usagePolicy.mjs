/** Hosted requests always need a durable reservation. Only local development may opt out. */
export function requiresUsageLedger(nodeEnv, vercelEnv, enabled) {
  return nodeEnv === 'production' || vercelEnv === 'production' || vercelEnv === 'preview' || enabled !== 'false';
}

/** Blank configuration defaults to R500. An explicit zero pauses paid use. */
export function monthlyLimitCents(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return 50_000;
  if (!/^\d+$/.test(value)) return 0;
  return Math.min(50_000, Number(value));
}
