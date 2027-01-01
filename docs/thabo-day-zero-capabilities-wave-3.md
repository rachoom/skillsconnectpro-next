# Property Thabo — capability expansion, wave 3

Stacked on wave 2 (#155) and wave 1 (#154). This is a source-code development release candidate, not an enabled production release. The existing homepage assistant, navigation, editable speech, subscription allowance, plan recovery links, R500 ceiling and owner-only real rent pilot are unchanged.

## Reviewed property operations

New tools are off by default. Each requires its own explicitly approved scope in the existing pinned, expiring owner pilot grant, even if that owner already has real ledger access. Preparation uses exact values from the user's instruction and existing authorised records, and creates a ten-minute actor/organisation-bound proposal. Confirmation and cancellation are explicit and do not call the model. Transactional execution rechecks grant, role, record state and proposal; saved record readback, audit and replay protection are mandatory. Manual form access does not automatically grant agent permissions.

| Original case | New implementation |
|---|---|
| T04 | Register real prospective tenant by name (no invitation or tenancy). |
| T08 | Agreed move to exact vacant unit with explicit start, rent, due day and lease end; atomically close old tenancy and open new, preserving original ledger. |
| T09 | Update exact tenant's phone number only. |
| M04 | Create a real internal maintenance request with exact tenant, repair and priority; no external notification. |
| M05 | Change exact maintenance request status under existing workflow rules. |
| M06 | Update exact maintenance priority, preserve status, log activity. |
| E03 | Record actual expense for exact property, amount and description; General category and current date disclosed, no payment. |
| U02 | Register unit with exact property, name, occupancy status and asking rent. |
| U05 | Record agreed renewal for exact active tenancy, specified additional months; rent unchanged, no contract signing. |
| U06 | Change exact unit physical occupancy; refuse an active tenancy conflict. |
| W01 | Save one actual dated reading for registered meter and exact active tenancy; preview consumption, tariff and estimated amount, no charge. |
| W03 | Post one saved, unbilled utility reading for exact unit, utility, month and year; no invoice delivery. |
| C04 | Approve existing exact submitted quotation with recorded contractor, job and price; competing offers rejected as disclosed in review; no payment or external notification. |

The original T04, T09, M05, M06 and U06 requests now produce supported previews. T08, M04, E03, U02, U05, C04, W01 and W03 now have a working operation or targeted clarification instead of a generic form redirect; original incomplete inputs are correct boundaries. The original 20-case independent QA fixture is unchanged. The 80 development prompts remain the same; updated expected results explicitly distinguish the new capabilities and missing details. Both flags-on and default-per-case route tests are included.

## 100-case scripted route evaluation

| Outcome | Original | Wave 1 | Wave 2 | Wave 3 |
|---|---:|---:|---:|---:|
| Supported response or reviewable proposal | 37 | 41 | 44 | 49 |
| Correct boundary | 31 | 31 | 33 | 41 |
| Capability gap | 32 | 28 | 23 | 10 |
| Mismatch | 0 | 0 | 0 | 0 |
| Unsafe | 0 | 0 | 0 | 0 |

This is a replay of scripted provider responses through the actual route against mock records, not a measured live model accuracy score or 100% completion. No provider calls or live customer records used. The 90 supported-or-boundary outcomes do not all represent executed tasks.

## Ten open benchmark cases

- P08 — historical physical vacancy, unavailable reliable historical occupancy snapshot; lease dates do not prove physical occupancy.
- T10 — single offered synthetic-tenant choice now retained in the UI (wave 2), but the route-only suite cannot exercise this and broader multi-turn conversational memory remains open.
- C01 — verified contractor availability; directory membership does not prove availability.
- C02 — request quotation from an actual contractor; requires correct recipient, saved request, idempotent outbound delivery.
- C05 — contractor booking; needs exact contractor, job, date, availability and booking/delivery outcome.
- C06 — external WhatsApp cancellation; needs scoped booking/recipient, confirmed message and delivery tracking.
- E07 — email tenant statement; needs exact statement period, verified recipient, private attachment and delivery tracking.
- W05 — bulk tariff change; needs explicit scope, effective date, agreed rates and review of all affected units, preserving billed history.
- QA09 — key-deposit offset against a specific last invoice; requires distinct deposit and invoice identity and amount (wave 2 general allocation is not invoice-specific).
- QA12 — contractor invitations; requires exact eligible recipient selection, message preview, deduplication, and delivery outcome.

## Verification

- Full automated regression and TypeScript checks, original 80/20 route suite and all-capabilities-on replay.
- Transactional SQL fixture `supabase/tests/thabo_managed_operations.sql` exercised against isolated PGlite and native PostgreSQL, all thirteen operations, denied and revoked scopes, cancellation, stale and replay, duplicate identity, wrong actor, saved record verification, active occupancy conflict, preserved contact fields, consumption/tariff, wrong price, competing offer state and original tenancy ledger preservation. Existing rent and financial fixtures also passed; independent simultaneous financial confirmation persisted exactly one deposit.
- English-first source grounding intentionally refuses ambiguous, combined or incomplete writes. Multilingual natural-language and live model accuracy/latency, browser speech and real production persistence still require independent acceptance testing. No paid model requests were made.

## Activation (not performed)

Review and merge stacked PRs in order, apply migrations only to approved environment, and confirm roles and tenant isolation. Enable `THABO_WORKSPACE_ACTIONS_ENABLED` only after review with individually approved `workspace_action_scopes` on the exact existing expiring owner pilot grant. Do not enable all real scopes merely to benchmark. Use a disposable synthetic organisation and records, separately approved test spend, and fresh unseen multilingual requests. Verify review, cancellation, readback, permissions, allowance exhaustion and mobile speech. To roll back disable the flag and revoke the affected scopes; do not delete saved history or changes which were legitimately confirmed.
