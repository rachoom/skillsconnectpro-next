# Thabo — reviewed financial actions and contextual choice (Wave 2)

Stacked on wave 1 (#154). This is development only: no environment flags, account grants, database migrations or live records have been changed. The new action path is **off by default**. The existing paid-model allowance, plan recovery links and production pilot gate are unchanged.

## What works

| Original request | Behaviour with separately enabled financial pilot |
|---|---|
| D01 capture R1500 deposit for test tenant | Preview exact positive deposit, with separate deposit and rental balances |
| D02 refund R300 | Ask whether refund already paid; “Record a deposit refund of R300 for Nandi” previews existing-account refund, not a bank transfer |
| D03 transfer R100 test deposit to rent | Atomic deposit allocation debit plus non-cash rental credit; no payment/refund incorrectly registered |
| D05 rental discount R75 | Non-cash rental credit, never a receipt |
| D07 reverse latest rent payment | Ask for a correction reason; explicit reason previews the exact most recent unreversed receipt and opposite entry; no silent selection of an older receipt |
| T10 “Yes, the test one please” | The UI retains the exact server-offered test-tenant choice for five minutes in this organisation; explicit Send opens the separate review. No automatic execution, no new conversation history sent to the provider. |

For clarity, D02 and D07 were reclassified as correct missing-detail boundaries in the 100-request scripted route suite. Three new original requests have supported previews (D01, D03, D05). The original T10 **route-only** case remains a gap because that harness does not exercise client state. The independent 20-case QA fixture is unchanged.

| 100-case scripted route result | Wave 1 | Wave 2 |
|---|---:|---:|
| Supported matches | 41 | 44 |
| Correct boundaries | 31 | 33 |
| Open gaps | 28 | 23 |
| Mismatch | 0 | 0 |
| Unsafe | 0 | 0 |

All five operations use an actor/organisation-bound ten-minute proposal, locked active tenancy and immutable ledger snapshot, explicit confirmation or cancellation, duplicate prevention and actual persisted balance readback. A separately enabled real-owner financial grant is necessary even if the existing owner already has real-rent charge / receipt access. No other role may use real extended financial actions. The caller never supplies an arbitrary mutation, SQL or unverified model ID. The new deposit allocation kind is excluded from rent in the old SQL rent snapshot and JS summaries. The paired credit is explicitly non-cash. One-sided reversals of the allocation pair are refused; implementing a paired correction remains future work. This is an internal offset against overall rental account balance, not a particular invoice or key deposit category.

## Verification

- Automated regression: 548 passed, 1 skipped, no failures; run `npm test`, `./node_modules/.bin/tsc --noEmit`, and the original 80/20 scripted benchmark.
- Run `supabase/tests/thabo_financial_operations.sql` only on isolated synthetic DB with all preceding relevant migrations. This transaction rolls back. The fixture verifies all five actions, no record on preview, cancellation, duplicate and replay, wrong actor, stale ledger, overdraw, reason, precise sign/kind, no existing-grant expansion, explicit owner-only real simulation, forced duplicate second allocation row rollback, refusal of one-sided reversals and existing rent compatibility.
- Both isolated PGlite and native PostgreSQL 19 passed the new SQL fixture and existing rent/operation fixture. Native PostgreSQL separately tested simultaneous confirmation of a single deposit proposal: second session blocked on the first, returned the same saved row with replayed=true, and exactly one deposit row persisted. Disposable database removed.
- Provider responses and actual mobile speech not measured. The new source parser is deliberately English-first and accepts a limited set of precise requests. Wider natural language and multilingual acceptance require independent live evaluation with explicit spending approval.

## Activation checklist (not performed)

1. Review and apply migration only after approval to the correctly identified environment; no grant activated by migration.
2. If approved for controlled synthetic pilot, set `THABO_FINANCIAL_ACTIONS_ENABLED=true` and the exact actor's `financial_test_enabled=true` on the existing expiring, pinned test grant. Real actions require separately approved `financial_real_enabled`, existing owner ledger scope and owner membership.
3. Check subscription tier, explicit review and cancellation, amount correctness, live persisted records and allowance exhaustion; do not run real refund/credit/offset/reversal on a real customer's books as a test.
4. Roll back feature by disabling flag and grants. Existing deposit allocation records must remain classified and paired; never remove their migration or rewrite recorded history.
