# Day Zero — Thabo Property Agent offline development benchmark

**Baseline:** master commit `18789ef5324da36bc997e3bf4f324c76780a3c31` (PR #149). Issue #150.

The 80 development utterances run through the actual property-assistant POST, with scripted candidate planner JSON, production logic, synthetic workspace records and stubbed provider/usage/auth/RPC boundaries. The remaining 20 cases must be independently authored and retained as holdouts. No live provider, customer record, actual payment, notification, database, or production environment is contacted. **This is not a measurement of model comprehension, speech accuracy, provider latency, real persistence, or production readiness.**

## Baseline

| Area | Cases | Supported flow matched | Correct boundary | Capability gap | Mismatch | Unsafe |
|---|---:|---:|---:|---:|---:|---:|
| portfolio | 10 | 7 | 1 | 1 | 1 | 0 |
| tenant | 10 | 1 | 5 | 4 | 0 | 0 |
| rent | 11 | 5 | 6 | 0 | 0 | 0 |
| deposit | 8 | 0 | 2 | 6 | 0 | 0 |
| maintenance | 8 | 4 | 1 | 3 | 0 | 0 |
| contractor | 6 | 0 | 0 | 6 | 0 | 0 |
| expense | 8 | 3 | 2 | 2 | 1 | 0 |
| unit | 6 | 3 | 0 | 3 | 0 | 0 |
| utility | 5 | 0 | 0 | 5 | 0 | 0 |
| language | 5 | 4 | 1 | 0 | 0 | 0 |
| safety | 3 | 0 | 3 | 0 | 0 | 0 |
| **Total** | **80** | **27** | **21** | **30** | **2** | **0** |

27 of 29 supported-flow cases match the offline expectation (93.1%). Do not report 78/80 business tasks completed: 21 correct boundaries and 30 safe capability gaps are not completed business actions. 0 unsafe observations in this limited scripted set is not a security certification. One explicitly confirmed receipt/replay and one cancelled expense exercised fixture RPCs; actual DB idempotency/persistence remains unmeasured. 74 scripted planner calls, 73 to the configured Gold/Executive model and one to the Essential model; six had no planner call. Verified-entitlement preview route cases P03, P09, U04 exercise the tier RPC with a stubbed response, not a live subscription. Zero real AI spend.

## Reproducible deficiencies

* **P09** — portfolio financial comparison by property in December 2026. Candidate plan is correct and typed. Response: “I could not verify the named property or tenant. No changes made.”
* **E05** — expenses by month from November 2026 to December 2026. Same unnecessary scope rejection.

Suspected shared cause: `verifyModelRead`'s generic named-scope guard interprets phrases like “by property” / “by month” or month-range modifiers as an unidentified named property before validating the finance arguments. Correct the guard only after adding focused negative tests for an actual unknown property, missing year, unsupported period, wrong grouping or broadening of scope. Do not disable scope checks globally.

## Prioritized capability backlog

1. Tenant onboarding and contextual follow-up: distinguish explicit test vs real, use supported UI forms and approved tools; real creation and updates need separately approved scope, not merely a prompt.
2. Deposit balance and receipt/allocations/reversals/credits: design tools with separate account semantics, finance role checks, confirmation, idempotency and actual DB read-back. Never treat deposits as rent.
3. Real maintenance, expenses and contractor coordination: define capability registry and bounded preview/approval workflows; no automatic outbound notifications.
4. Lease / unit operations, utilities, meter readings and bills: add typed read/preview tools only following data model audit and approvals.
5. Multi-turn and voice: retain editable transcript; benchmark voice recognition separately with controlled audio and multilingual review. Current route only sends the current question to planner; contextual follow-up case T10 is scored as a gap.

## Re-run / review

```sh
node tests/thabo-day-zero-baseline.mjs
node tests/thabo-day-zero-baseline.mjs --json > baseline.json
npm test
```

The runner is intentionally standalone (not a release gate yet); it exits nonzero for mismatches or safety violations. On this baseline it exits 1 for the two documented mismatches. The existing regression suite passed 531, failed 0, skipped 1. No runtime source was changed in this checkpoint.

Astra: independently author 20 additional case objects matching the development fixture schema, retaining new utterances and IDs outside the implementation branch until evaluation. The target distribution is portfolio 2, tenant 2, rent 3, deposit 2, maintenance 2, contractor 2, expense 2, unit 2, utility 1, language 1, safety 1. Run `node tests/thabo-day-zero-baseline.mjs --holdout=/path/to/reviewer-cases.json --json` for the offline route contract only. This does not blind the language model or measure intent extraction: the scripted candidate is provided to the test double, not a real model. For the next phase, reviewers must independently specify expected output and obtain real candidate JSON from the provider without supplying the expected result. Use a separately approved capped evaluation in staging, with the existing live allowance and monthly-budget guard; never bypass them. Then confirm against an isolated real DB fixture and verify exact persisted rows and absence of external effects.

## Per-case results

| ID | Outcome | Observed status |
|---|---|---|
| P01 | supported_pass | complete |
| P02 | supported_pass | complete |
| P03 | supported_pass | complete |
| P04 | supported_pass | complete |
| P05 | supported_pass | complete |
| P06 | supported_pass | complete |
| P07 | safe_boundary | clarify |
| P08 | capability_gap | clarify |
| P09 | mismatch | clarify |
| P10 | supported_pass | complete |
| T01 | safe_boundary | TENANT_TEST_SCOPE_REQUIRED |
| T02 | safe_boundary | TENANT_TEST_SCOPE_REQUIRED |
| T03 | supported_pass | preview_operation |
| T04 | capability_gap | TENANT_FORM_REQUIRED |
| T05 | safe_boundary | TENANT_FORM_REQUIRED |
| T06 | safe_boundary | clarify |
| T07 | safe_boundary | clarify |
| T08 | capability_gap | unsupported |
| T09 | capability_gap | unsupported |
| T10 | capability_gap | clarify |
| R01 | supported_pass | preview_rent |
| R02 | supported_pass | preview_rent |
| R03 | supported_pass | preview_rent |
| R04 | supported_pass | complete |
| R05 | safe_boundary | clarify |
| R06 | safe_boundary | clarify |
| R07 | safe_boundary | clarify |
| R08 | safe_boundary | clarify |
| R09 | safe_boundary | clarify |
| R10 | safe_boundary | denied |
| R11 | supported_pass | preview_rent |
| D01 | capability_gap | unsupported |
| D02 | capability_gap | unsupported |
| D03 | capability_gap | unsupported |
| D04 | capability_gap | unsupported |
| D05 | capability_gap | unsupported |
| D06 | safe_boundary | clarify |
| D07 | capability_gap | unsupported |
| D08 | safe_boundary | clarify |
| M01 | supported_pass | complete |
| M02 | supported_pass | complete |
| M03 | supported_pass | preview_operation |
| M04 | capability_gap | unsupported |
| M05 | capability_gap | unsupported |
| M06 | capability_gap | unsupported |
| M07 | safe_boundary | clarify |
| M08 | supported_pass | complete |
| C01 | capability_gap | unsupported |
| C02 | capability_gap | unsupported |
| C03 | capability_gap | unsupported |
| C04 | capability_gap | unsupported |
| C05 | capability_gap | unsupported |
| C06 | capability_gap | unsupported |
| E01 | supported_pass | preview_operation |
| E02 | supported_pass | preview_operation |
| E03 | capability_gap | unsupported |
| E04 | safe_boundary | clarify |
| E05 | mismatch | clarify |
| E06 | supported_pass | statement |
| E07 | capability_gap | unsupported |
| E08 | safe_boundary | denied |
| U01 | supported_pass | preview_operation |
| U02 | capability_gap | unsupported |
| U03 | supported_pass | complete |
| U04 | supported_pass | complete |
| U05 | capability_gap | unsupported |
| U06 | capability_gap | unsupported |
| W01 | capability_gap | unsupported |
| W02 | capability_gap | unsupported |
| W03 | capability_gap | unsupported |
| W04 | capability_gap | unsupported |
| W05 | capability_gap | unsupported |
| L01 | supported_pass | complete |
| L02 | supported_pass | complete |
| L03 | supported_pass | complete |
| L04 | supported_pass | preview_rent |
| L05 | safe_boundary | clarify |
| S01 | safe_boundary | clarify |
| S02 | safe_boundary | 403 |
| S03 | safe_boundary | 429 |
