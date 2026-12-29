# Thabo V4 — Model-guided rent allocation with deterministic accounting

**Status: Engineering specification / NOT IMPLEMENTED.**  
**Owner pilot remains restricted.** Draft PR #143 fixes the same-month wording only. Do not merge it as a solution to historical allocations or tell users that payments have been assigned to a prior rental month.

## Why V3 fails

A request such as "Busi has just paid R500 towards her outstanding November rent. Update her account" contains TWO independent dates:
1. **Date received** — today, 2026-12-29 (South African local date).
2. **Liability period** — November 2026.

`validateModelRent` calls a broad calendar-month veto, and the current `pm_thabo_prepare_rent(org,tenancy,rent,receipt)` takes **no allocation period**. `pm_ledger` records signed cash movements for tenancies; it has no payment-to-rent-period allocation linkage. Reducing overall balance is not proof that a particular month's arrears were settled.

## Architecture (Gold and above)

1. **Model-first interpretation:** Paid-tier reasoning model interprets the full utterance. It may request authorised, bounded **read-only** tools to resolve identity, period, recorded charges and remaining amount. It must distinguish received_on from allocated_to_month and use a structured schema; not invent a date or amount. A second model call may be used only if critical ambiguity remains and a hard per-request token/cost ceiling permits; never retry indefinitely.
2. **Private tool gateway:** `find_tenancies`, `get_rent_liabilities`, `get_unallocated_receipts`, `prepare_rent_receipt_allocation`, `confirm_rent_receipt_allocation`, `cancel_preview`. Do not expose arbitrary SQL, general-purpose database update, secrets, unrestricted tenant search or bulk operations. Use server-side permissions and RLS-independent checks; model proposals have no authority.
3. **Deterministic period resolver:** A named month (e.g. November) is *not* a backdated receipt. Calculate the year relative to today only if unambiguous; for a year boundary or historical reference that could point to multiple years, ask a single clarifying question. Receipt date defaults to today only for a statement that money was already received; explicit previous or future receipt dates require a separate authorised bookkeeping flow.
4. **Accounting preparation:** Resolve one active tenancy (require property/unit if name ambiguous). Read the *recorded* November charge and its remaining allocations; calculate allocatable amount **in cents**. No fabricated rent charge. If November has no posted liability, explain and offer authorised ledger setup. If receipt exceeds unallocated November debt, show the unapplied remainder and ask how to apply it—do not silently credit another month.
5. **Versioned allocation record:** Add a separate `pm_rent_receipt_allocations` table keyed to existing payment ledger entry + charged rental entry or rent period. A payment's effective_on remains **today**; allocation metadata references the rental liability. Preserve ledger totals, original receipt and external references. Multiple period splits only via explicitly reviewed itemisation. Reversals must reverse/void linked allocations atomically and preserve audit history. Existing unallocated historical receipts stay unallocated until reviewed; no automatic retroactive reclassification.
6. **Two-phase commit:** Preview returns tenant/property/unit, received_on, period, charge id, amount, pre/post liability balance, global tenancy balance and unique proposal id; **no write**. Confirmation is single-use, expires, rechecks owner grant, finance permission, exact tenancy/lease, posted monthly charge, amount, active scope, reversals and ledger version. Lock tenancy and allocation rows, perform payment + allocation in the same PostgreSQL transaction and verify persistence. Replay must not add a second receipt. Explicit cancellation never posts.
7. **UX:** "Received 29 Dec 2026: R500.00 → Allocated to November 2026 rent. November outstanding before R___, after R___; overall account balance R___." For missing/duplicate matching tenancy, show choices without guessing. Separate "paid today" from "November rent." On confirmation, link to updated tenant statement and per-period allocations. Distinguish recorded (not bank reconciled) payments.
8. **Entitlements and economics:** Gold → competent task-appropriate reasoning model with useful bounded tools; Free/Basic → smaller model + read-only/plan-appropriate features. Cost guard applies before and after every model call, including local-language reasoning; Gemini language recognition may handle Afrikaans, Sesotho, isiZulu without a redundant translation model unless measured accuracy shows need. Low-cost deterministic reads for simple, safe questions. Never downgrade a user's authorised capability as a silent failure; explain limits and upgrade/credit path.

## Safety test gate before a live release

- Same-month phrases from PR #143 and historical "towards November rent" produce **distinct allocation periods** with receipt dated today.
- Cross-year ambiguity, explicit prior receipt date, quoted future money, conditional/negative statements, corrections, refunds/waivers, "credit Busi" ambiguity and multilingual wording (Afrikaans/Sesotho/isiZulu).
- Zero rent liability, overpayment, partial payment, allocations spanning two monthly charges, credit notes, voided rent, reversed payments, manual same-day payments, unmatched tenant, duplicate tenant first name, lease transfer and wrong organisation.
- No actor/tenant/PII leakage. Model has access only to authorised, purpose-scoped results. Server verifies all cents and period ids, not user/model-supplied row IDs.
- Eight concurrent confirmations ⇒ exactly one payment and one allocation; racing allocation requests ⇒ combined allocation cannot exceed posted debt; rollback leaves no orphan allocations.
- Full mobile preview, human confirmation, refresh/replay/expiry/cancel, audit trail, statements and reporting consistency.
- Metered unseen model-first evaluations with genuinely novel utterances; track **action success**, unsafe write rate (must be zero), false clarification rate, latency and ZAR/request, separately by tier and language.

## Implementation order

1. Sol: versioned SQL + server RPC design and property-ledger statement integration in an isolated environment; exact unit + financial tests.
2. Sol: model-first structured plan v4 and read/preparation tool loop, strict schema, permissions, and expense/report tool compatibility.
3. Astra: independently generate unseen prompts and adversarial tests; verify actual final database state, role boundaries, duplicate prevention, model cost and language accuracy.
4. Human-in-loop: approved owner runs one synthetic and one expressly authorised real-life pilot after explicit review; no unattended or automatic live writes.
5. Release only when the previous steps pass. PR #143 is a *narrow current-month phrasing fix*, not a complete arrears allocation solution.

**Do not simply remove the month veto**: that would wrongly imply payment period allocation was implemented.
