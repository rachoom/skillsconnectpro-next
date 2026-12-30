# Property Thabo — capability expansion, wave 1

Continuation of the 100-request QA audit (#153, issue #150). Four of the 32 missing request capabilities now have genuine, validated, read-only tools. 22 additional requests return a specific role- and module-checked manual workspace destination; these remain gaps, not completed agent tasks. No new write permissions or provider routes were added.

## Regression checkpoint

| Scenario result | #153 | Wave 1 |
|---|---:|---:|
| Supported match (read or reviewable preview) | 37 | 41 |
| Correct boundary | 31 | 31 |
| Capability gap | 32 | 28 |
| Mismatch | 0 | 0 |
| Unsafe | 0 | 0 |

The 80 development and original 20 QA cases replay scripted provider JSON against the actual property assistant route. They measure validation, scoped records, exact calculations, intended side effects and recovery, not live model comprehension, latency, transcription, or production persistence. The 20-case QA set is unchanged. The first-wave new tools use conservative English source matching; further phrasing and Afrikaans, Sesotho and isiZulu support need separate unseen evaluation. Actual provider cost in this run: R0. Regression suite: 542 passed, 1 skipped, zero failures. TypeScript: passed.

## 32 gap requests

| ID | Capability | Wave 1 result |
|---|---|---|
| P08 | Historical vacancies | Open; requires historical occupancy snapshots or reconstruction rules |
| T04 | Real tenant registration | Existing manual registration; real automation still open |
| T08 | Tenant move | Leases/occupancy navigation only |
| T09 | Contact change | Tenant directory navigation only |
| T10 | Conversational follow-up | Open; needs scoped, expiring conversation state |
| D01 | Deposit receipt | Ledger navigation only |
| D02 | Deposit refund | Ledger navigation only |
| D03 | Deposit allocation | Ledger review only |
| D04 | Current deposit balance | **Implemented**: exact active tenancy, as-of-date ledger deposit kept apart from rent |
| D05 | Non-cash rental credit | Ledger navigation only |
| D07 | Payment reversal | Ledger navigation only |
| M04 | Real maintenance creation | Maintenance form navigation only |
| M05 | Maintenance status | Maintenance records navigation only |
| M06 | Maintenance priority | Maintenance records navigation only |
| C01 | Contractor availability | Contractor directory navigation only; availability not inferred |
| C02 | Request quote | Quotations workspace navigation only |
| C03 | Compare quotations | **Implemented**: exact request and property scope, stored ZAR quote amounts and statuses |
| C04 | Accept quote | Quotations workspace navigation only |
| C05 | Booking | Scheduling workspace navigation only |
| C06 | External WhatsApp message | Contractor directory navigation only; no message sent |
| E03 | Real expense | Expense form navigation only |
| E07 | Email statement | Ledger and statement navigation only; no email sent |
| U02 | Real unit creation | Unit form navigation only |
| U05 | Renew lease | Lease navigation only |
| U06 | Change occupancy | Unit records navigation only |
| W01 | Meter reading | Disabled in benchmark fixture; guidance available when utilities enabled |
| W02 | Utility consumption | **Implemented**: exact supplied readings, decimal difference, no charge or meter mutation |
| W03 | Utility bill | Disabled in benchmark fixture; guidance available when utilities enabled |
| W04 | Meter history | **Implemented**: exact property, utility and recorded history, posting status |
| W05 | Bulk utility tariff | Disabled in benchmark fixture; utility review guidance when enabled |
| QA09 | Deposit offset | Ledger review only |
| QA12 | Contractor invitations | Contractor directory navigation only |

Scope rules: no guessed tenant, property, maintenance title or amounts. Duplicate/ambiguous identities stop; unsupported periods and combined read/write instructions stop. Meter history and utility calculation require the utilities module; deposit balance requires rent; restricted roles cannot call these tools. Guidance comes from static allowlisted destinations, never a provider-supplied URL, and does not execute, set form values, grant permissions or send notifications. The existing allowance message, plan link, monthly ceiling, payment flows, owner pilot and explicit confirmations are unchanged. New read-only tools use the existing authenticated workspace record loader. No database migrations in wave 1.

## Next engineering sequence

1. **Financial test actions:** synthetic deposit receipt, refund, deposit offset, credit, reversal. Use exact decimal-to-cents extraction, current tenancy scope, dedicated types, database-backed review token, atomic confirmation, duplicate/replay/concurrency checks, and audit records. Model never writes or calculates authoritative balances. Deposit offsets must reconcile both accounts in a single transaction; never turn a deposit into cash rent. Review real financial expansion separately.
2. **Property operations:** synthetic tenant/contact/lease/unit/repair create and changes, followed by explicit authorisation for real records. Preserve legal/accounting history, valid transitions, tenancy uniqueness, property access and confirmation. Add expiring one-turn clarification state to avoid guessed follow-ups.
3. **Contractors, statements, utilities:** scope recipient and record, confirm before any booking/quote decision/invitation/external notification, apply approved tariffs with verified calculations and review exact proposed deltas before posting. Fetch real availability instead of fabricating it.
4. **Independent paid-model acceptance:** fresh unseen multilingual prompts and multi-turn tasks under the approved test-spend limit; verify actual database readback, role and organisation separation, allowances, editable speech, latency and ordinary Gold/Executive experience. No production release until reviewed.

Run:
```sh
node tests/thabo-day-zero-baseline.mjs
node tests/thabo-day-zero-baseline.mjs --holdout=tests/fixtures/thabo-day-zero-qa.json
node --test tests/thabo-read-expansion.test.mjs
npm test
./node_modules/.bin/tsc --noEmit
```

No live provider call, customer-data mutation, production deployment or database configuration change was made.
