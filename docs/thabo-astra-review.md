# Thabo v2 independent review • 28 December 2026

**Decision — hold the live rollout.** The corrected branch passes local checks. A measured provider evaluation and the owner’s release decision remain outstanding. No deployment, live account change, billing activation or customer transaction was part of this review.

## Findings on PR #139 at 780f564

The first 15 challenges were written before the fixes. Twelve failed, including unsafe suggestions and missing route checks. All 15 now pass. Several cases deliberately give the route a wrong model response to test its defences. This sample cannot establish the percentage of real customer questions Thabo will understand. No unauthorised live write was demonstrated.

| Severity | Reproduction and risk | Correction and expected behaviour |
| --- | --- | --- |
| High | With a positive stubbed database grant, use another production account to request a receipt or confirm an existing preview. The route could reach rental RPCs outside the configured account. Database checks still applied. | Both entry points check the exact account and organisation. Non-pilot requests stop before either RPC. |
| High | The earlier database helper matched a tenant name. Two different tenancies can have the same name. | A privileged operator must bind an exact tenancy ID. A matching name alone cannot qualify. Reassigning the grant invalidates a pending confirmation. |
| High | Return an affirmative R318.27 receipt draft for a negated Afrikaans or Sesotho instruction, a hypothetical question, a different day or an additional recipient. Return a lease charge alongside a requested payment. | Reject uncertain dates, negatives, conflicting known targets and unsupported amounts. Only the local parser can bind combined actions or a requested closing figure. No model output directly commits a change. |
| High | Ask for December payments for Lebo Demo and return an all-portfolio arrears restatement. Ask for vacancies at eFern Lodge only and return all vacancies. | Check the rephrased tool against the original request, including names, periods and property prefixes. Refuse a mismatched scope. |
| High | Return false or no data from the usage settlement RPC after the model replies. | Require a positive acknowledgement in v2. Stop the suggestion, log only opaque identifiers and retain an uncertain reservation for reconciliation. No automated second call. |
| Medium | Supply incomplete token counts or an invalid exchange rate. A lone total could be billed as cheap input. | Use the reservation for unverifiable counts. Count thinking tokens, apply the existing fallback exchange rate and retain actual estimated overages. |
| Medium | A single planner prompt contained incompatible instructions to reject all writes and also prepare drafts. | Use one catalogue and explicit proposal schemas only for the eligible pilot. |

## Reproduce locally

Run `npm test`, `npx tsc --noEmit` and `npx next build`. The review used synthetic Supabase build values. The suite reported 432 passes, zero failures and one skipped PayFast preview preflight. TypeScript and all 70 static pages passed. The route harness uses a fixed clock, synthetic data, mocked auth/RPC and simulated provider replies. The guard tests exercise the real pricing and settlement code with mocked RPCs. Additional positive cases cover four property-specific vacancy requests and three mixed-language receipt drafts. Only review creates a preview. The review step made zero provider calls.

For the database test, use a **new disposable** PostgreSQL cluster on loopback port 56433, database postgres, with a local administrative PGUSER. Install pg in a temporary directory, copy tests/sql/thabo-concurrency.mjs there, then from the repository root run `THABO_DISPOSABLE_PG=yes PGUSER=<local-role> node <temporary-directory>/thabo-concurrency.mjs`. Discard the cluster afterwards. The runner refuses populated databases and leaves synthetic rows. The review used PostgreSQL 19 beta, pg 8.23.1, 20 repository migrations and minimal auth/storage stand-ins. Hosted Supabase and live credentials were outside the test.

- Active, trial, expired, missing, future, cancelled and cross-organisation entitlement checks passed. Viewer, wrong organisation, expired preview, revoked grant, changed balance, unbound grant and same-name tenancy checks passed.
- Eight simultaneous confirmations produced one R7,123.45 charge and one R1,750.29 receipt. Seven replayed the first result. Balance R5,373.16. Two independent matching R19.99 previews produced one additional receipt, leaving R5,353.17. Duplicate rent and receipt were rejected.
- All four synthetic operation types persisted correctly inside a rollback transaction. Six parallel expense confirmations produced one R123.45 expense. Cancellation and statement scope passed.
- Of 208 concurrent R2.50 reservations, 200 succeeded and eight were refused at R500. Eight settlements for the same reservation applied R0.17 once. The remaining reserved balance was R497.50. A missing reservation returned false. A reservation ceiling does not guarantee the final provider invoice if actual charges exceed estimates.

## Routing and cost comparison

Run `THABO_LOCAL_BENCHMARK=1 node --test --test-name-pattern='fixed synthetic' tests/thabo-audit.test.mjs`. Six successful read requests repeated 20 times per arm after warmup, with identical simulated provider output. The legacy arm uses the previous routing flag on the corrected code. Timing measures the local harness only. Illustrative costs assume 2,000 input tokens and 600 output tokens including thinking at R20/USD, using the repository rates and rounding per call. No provider was billed for these tests.

| Routing | Local / standard / stronger calls | Median / p95 local ms | Estimated cents per successful task |
| --- | --- | --- | --- |
| Previous | 40 / 80 / 0 | 1.04 / 2.12 | 5.33 |
| Standard | 40 / 20 / 60 | 0.90 / 1.50 | 8.83 |
| Gold | 40 / 0 / 80 | 1.02 / 1.92 | 10.00 |

The small repeated workload favours stronger routing on Standard for language and financial work. Real demand, failures, token use and plan margins remain unknown. No change to prices, funded allowances or the R500 cap is justified by this experiment.

## Remaining gates and safe rollback

1. Verify configured model access and rates in the approved budget path. Compare real cost per correct task and latency with the old routing on previously unseen, independently scored English, isiZulu, Sesotho, Afrikaans and mixed-language requests. Involve fluent native reviewers. Record failures, sample sizes and uncertainty. Require at least 95% correct intent, exact fixture amounts, no permission or confirmation failures and zero duplicates. The local sample cannot certify this gate. Conservative text checks can still miss unfamiliar phrasing or decline legitimate instructions.
2. The entitlement table has no automatic subscription activation. Do not promise paid upgrades until billing activation and access changes are verified. A pilot quality override confers no additional write authority.
3. After explicit release approval, verify the deployed commit and both migrations. The exact tenancy migration intentionally leaves existing grants unbound. An authorised operator must verify the approved synthetic tenancy, account, organisation, unit and property, then set only that grant’s test_tenancy_id to the same UUID as THABO_RENT_PILOT_TENANCY_ID. Never infer it from a name. Confirm the live scope, grant expiry and role. Leave other accounts disabled.
4. Start with reads only, then preview and confirm one synthetic action, verify the persisted record and replay once. Stop on a mismatch. To pause writes, disable the database pilot grant. Disable THABO_TIER_ROUTING_ENABLED and remove THABO_PILOT_QUALITY_TIER for routing rollback. Retain the stricter database guard. Investigate unverified settlements against the usage ledger before any retry.
