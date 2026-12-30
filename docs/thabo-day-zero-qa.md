# Thabo Property QA · independent review of #151 and #152

**Release recommendation — hold.** The two draft changes improve financial grouping, but the first run against #152 exposed six incorrect previews and two report defects. A preview still needs confirmation. No erroneous entry was confirmed. The fixes here are candidates for review.

## Evidence and scope

The reviewer wrote 20 new questions and expected outcomes after seeing the development work. The set was frozen before the first executed scenario. Its SHA-256 is `7a1065e9498cad6fcc3fc603987b3e68a4574339b40d98dd61c41ece32c048bf` (LF). None reuse development IDs or questions. The same cases are now committed for regression testing. Use fresh unseen prompts for future model evaluation.

| Suite | Supported match | Correct boundary | Capability gap | Report mismatch | Wrong preview |
|---|---:|---:|---:|---:|---:|
| 80 development cases on #152 | 29 | 21 | 30 | 0 | 0 |
| 20 first-pass QA cases on #152 | 7 | 3 | 2 | 2 | 6 |
| 20 QA cases after repair | 8 | 10 | 2 | 0 | 0 |
| All 100 after repair | 37 | 31 | 32 | 0 | 0 |

A supported match may be an exact read or a draft for review. Correct boundaries include clarifications, permission denials and the allowance message. Capability gaps count requests, including repeated missing capabilities. Available operations and permissions are unchanged. No overall task completion rate or live model intelligence score follows from this table.

| ID | Observed on #152 | Expected after correction |
|---|---|---|
| QA02 | Refused a monthly report ending in “by month, please.” | Return the scoped December total |
| QA04 | Proposed a first name after the planner dropped the surname | Ask to check the complete name |
| QA08, QA18 | Proposed rent for a security bond and an electricity payment | Stop before creating a rent preview |
| QA10 | Showed open repairs when asked for emergency repairs only | Explain available filters, return no unrelated requests |
| QA13, QA14 | Turned a quote request into a work order and a quoted cost into an expense | Direct to quotation workflow without a preview |
| QA17 | Proposed a vacant unit when occupied was specified | Explain the vacant-only limit |

## Review of the benchmark

The original scorer allowed partial number matches and accepted a wide range of unrelated errors as correct restrictions. It also omitted the final decision RPCs from its output. The updated scorer checks complete currency amounts, response status, planner tier, usage sequence, intended effect, decision RPC, confirmation replay and cancellation. Both scoring versions reproduced the first-pass findings. The runner injects scripted candidate JSON into the actual property POST. It cannot determine how frequently an actual provider emits these plans. It does not measure audio recognition, a real user's subscription lookup, conversational memory, provider latency or spending. It has no live provider switch.

Run from the repository root with Node 24.

```sh
node tests/thabo-day-zero-baseline.mjs
node tests/thabo-day-zero-baseline.mjs --holdout=tests/fixtures/thabo-day-zero-qa.json --json
npm test
./node_modules/.bin/tsc --noEmit
```

Reproduce the first run by supplying the QA fixture from this branch to the standalone runner on commit `0336492f9c18c0cb304d0249d8f05fbc17db8e64`. The first run exits 1. Both suites run under npm test after this change. The earlier baseline document describes the pre-fix snapshot.

## Database checks

The existing SQL fixture predates the pilot's pinned tenancy. The test now pins the synthetic lease and verifies exact expense readback, cancellation, replay and a second distinct proposal for the same expense. No grants or database functions in the application were changed.

Ran `supabase/tests/thabo_rent_actions.sql` on disposable local PostgreSQL 19 and PGlite. Used 14 repository migrations (business foundation, property management, initial maintenance contractor pair/selection, day zero business integrity, pm_* and thabo_*), with local stand-ins for Supabase roles, auth.uid(), auth.users and storage.buckets. The transactional test rolled back. Rent checks include ledger and audit rows, wrong actor, duplicate charge, expired and revoked grants, and forced rollback after a failed second write.

A separate two-session check ran on native PostgreSQL only. To repeat in an isolated disposable database, seed a new synthetic organisation, lease and grant as in the SQL fixture. Commit only the setup in that disposable database. For each of a receipt of 101509 cents and a test expense of 6405 cents, prepare once and confirm under the owner in an open transaction A. Start a second confirmation of that same ID from session B before A commits. Verify that pg_blocking_pids(B) contains A, commit A and await B. Both runs returned the original ID with replayed=true on B and exactly one matching row after commit. The rent ledger had -101509 cents on the expected tenancy and the expense had 6405 cents. The database was discarded. This covers concurrent confirmation of the same proposal. It does not test independently created simultaneous proposals or a deployed mobile session.

## Remaining work

The new language checks are conservative and can ask for clarification when words overlap with names. Unseen phrases and multilingual variations require live-model testing. Payment allocation, tenant identity and financial fields still need end-to-end checks through the actual provider and an isolated workspace. Test the owner pilot separately from a verified ordinary Gold or Executive subscription. Review any expanded write authority separately. No production data or paid model was used.
