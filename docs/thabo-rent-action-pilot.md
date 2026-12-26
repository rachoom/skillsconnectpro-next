# Thabo – staging rental action pilot

## Supported commands
- Generate R5,000 rent, record R2,000 received and see R3,000 outstanding. For Example Tenant
- Generate R5,000 rent for Example Tenant
- Record a rental payment of R2,000 for Example Tenant
- Record R2,000 received for Unit 3

The tenant name, unit name or property / unit must match exactly and resolve to a single active tenancy. The agreed contractual rent amount must match the requested rent. Charge the current month, using the existing rent source key and agreed due day; record a receipt for today in Africa/Johannesburg. The displayed balance is derived from the entire recorded ledger as of today, excluding deposits, not from the requested arithmetic or a model. It may include previous months. Neither a bank payment nor a notification is initiated. Partial-period, different-date, multilingual and complex actions should use the relevant form until supported. This slice uses deterministic text parsing: zero extra AI tokens. The existing, budgeted read-only AI still handles other questions.

## Isolation and permissions
The route is hard-gated to the confirmed staging Supabase project hostname and non-production Vercel environment. Do not remove this guard without a deliberate release review. Only owner/manager/finance with rent module enabled may prepare or execute; SQL verifies identity, membership and module on each call. A stored, actor- and organisation-bound preview expires after 10 minutes. Confirmation cannot change amounts, identity or date. Fresh ledger and tenancy checks reject changed previews. Charge, receipt, both audit events and the recorded outcome are atomic; duplicate confirmations return the original result. Matching same-day receipts (including manual entries) and month rent are blocked conservatively; a legitimately distinct matching receipt requires the manual ledger form. The new table has RLS and no client table grants; only two authenticated, bounded RPCs are exposed. No open-ended model-generated SQL. No production migration or configuration change.

## Verification
Run node --test tests/property-rent-actions.test.mjs and npm run build. Apply the migration to isolated staging only, then run supabase/tests/thabo_rent_actions.sql (rollback fixture). Validate a signed-in browser session using synthetic accounts and compare the preview, then confirm and inspect the rental ledger. Cancel, retry and reload. Test another authorised role, a viewer and an organisation mismatch. On production the existing forms must continue to function, and the new action routes must stay disabled. Before production release, also run true concurrent confirmations in two sessions, browser tests with account switching and expiry, review financial write permissions and data retention, and obtain independent approval. No live customer or real payment should be used for this test.

## Next
Benchmark language and intent extraction models (Luna/Sol/Gemini) against a larger synthetic corpus, including compound requests and ambiguity. Keep all model outputs strictly as draft intent proposals, never as confirmation. Extend to other property operations only through separate allowlisted, validated functions.

The pilot's branch-specific Vercel preview uses the isolated staging public URL and publishable/anonymous keys. Privileged server DB and Gemini credentials are intentionally disabled for this preview; do not use it to test admin, external sending or paid AI. The staging schema also has a separately existing `pm_assistant_rent_payment` routine: reconcile overlapping implementations before any production migration; this pilot neither changes nor invokes that routine.
