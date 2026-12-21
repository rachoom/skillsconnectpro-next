# SCP Intelligence OS — release candidate status (21 December 2026)

**Release decision: HOLD PRODUCTION.** Draft PR #121; do not activate new recurring payments or increase R500 ceiling.

## Verified
- Merged current master into the feature branch with both parent commits; latest PR reported mergeable.
- Original Actions run 50672319486 returned failure, but job logs returned 404 BlobNotFound; root cause cannot be asserted. Replacement CI executes npm ci and npm run build; latest GitHub workflow also failed without available logs. Vercel first build reproduced two estimate fixture failures caused by the new attempt-accounting helper; updated the fixture. The next build passed 197 tests but failed TypeScript catalogue tuple inference, now corrected. Vercel deployment dpl_9DPsmnYzFyPgGbsTPyhqT49gnm1M reached READY for commit 4e8fe54e734c222bc9468fc7f92a56e860d3c7bd.
- Separate Skills Connect Pro Staging database, not production: budget, financial confirmation, price, sandbox recurring and photo allowance migrations applied.
- Rollback-only synthetic database test passed reserve R0.20 / reported R0.35, duplicate settlement, release, exhaustion, truthful overage, threshold alert deduplication and privilege denial. Parallel requests for same single allowance: one allowed, one blocked; released allowed reservation.
- Sandbox-ledger synthetic payment test passed initial activation, amount tampering, duplicate, cross-contract collision, renewal, failed status, cancellation and late charge review. No actual PayFast notification or charge.
- Synthetic image allowance test passed 20 Personal Gold image reservations across IP changes and denied the next and unapproved plan; rolled back. Actual image quality, latency and supplier costs still require testing.
- Staging Basic and Project Pass prices read back as R39 and R99. Existing transaction amounts and entitlement durations untouched. Contractor code price and plan UI changed for new checkout only.
- Security advisor returned informational RLS-with-no-policy for service-role-only tables; anon/authenticated access denied in SQL tests.

## Implemented
- R500 hard app and database ceiling; reserve before model dispatch, uncapped reported cost settlement, conservative hold/estimate on uncertain billed failures. No guard bypass. Exact actual cost can exceed the reservation; true supplier invoice reconciliation still required.
- Durable in-app alerts at 80%, 90% and 100%; command centre polls every 30 seconds while open. Increase request is logged for review, never modifies the ceiling. No external notification channel or approval/raise action yet.
- Manual, append-only monthly statement confirmations, gross/net/fees/refunds/taxes/obligations/capital/supplier AI/other costs, 20% plus 10% allocation, variance and cumulative R1m goal. These are attested manual inputs, not automated PayFast/bank/Gemini reconciliation; missing periods remain visible as unconfirmed.
- Catalogue of approved prices, sandbox only authenticated recurring checkout for Personal Gold and property tiers; contractor monthly checkout derives account identity server-side. New recurring contracts and payment receipts isolated from existing production payment system. Sandbox callback checks signature, merchant, validation and exact immutable amount, separate events and unique processor reference.
- Gated flagship photo endpoint uses server-resolved active Personal Gold, Growth or Property Gold entitlement, atomically reserves account photo quota and platform spend. Dedicated sandbox test UI. Existing pilot journeys remain unchanged when commercial sandbox is disabled.
- Gated personal model routing and voice access in commercial sandbox; existing tools remain read-only or navigate to human-confirmed forms.

## Critical blockers
- GitHub Actions logs missing; diagnose runner failure and obtain green checks on final commit. Vercel build alone is insufficient.
- Vercel Preview must point BOTH public and admin Supabase URLs to the verified staging project. No branch-specific config was present at inspection; do not assume preview is isolated.
- Sandbox recurring end-to-end checkout/ITN, failed payment, cancellation API and callback delivery not verified. Preview protection may block callbacks; preserve protection. Keep SCP_COMMERCIAL_SANDBOX_ENABLED unset/false pending controlled staging setup. Configure only sandbox PayFast credentials, explicitly isolated database project ref and HTTPS callback origin; no production payment switches.
- Staging lacks later production business membership/payment migrations. Bring staging schema to parity and validate role isolation, existing subscriptions, new checkout quote amounts/UI, and all billing flows. Recurring sandbox contracts are not live account/organisation commercial entitlements. Do not activate property billing before ownership and lifecycle integration is confirmed.
- Verify actual provider invoice/reported token pricing, bounded worst-case requests and voice costs before promising a supplier-side hard ceiling. Import confirmed supplier and processor statements, reconcile payment events and pending liabilities. No external invoice access was obtained.
- Benchmark per-product voice, vision, advanced reasoning and approved agent actions and finalize text/voice quotas. Do not advertise those as ready. Current advanced model and write-capable agent action productization not complete; read-only operations preserved.
- Confirm mobile flows and authenticated command centre, approval workflow for any future budget increase, and alerts outside the open dashboard if desired.
- Promote only after all critical gates pass. No production deploy, real AI call, payment or ceiling change in this release work.
