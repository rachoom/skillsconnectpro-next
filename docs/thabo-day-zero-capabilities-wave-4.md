# Thabo Day Zero — final ten benchmark gaps (Wave 4)

Stacked on #156, #155, #154. This is a development candidate only. No live database migration, role grant, external notification, AI call or production configuration change was made. Keep the existing allowance and plan links, Gold/Executive model routing, R500 AI ceiling, and speech edit/review flow.

## Results and what the original prompts actually need

| Original case | Result with the extension enabled |
|---|---|
| P08 Historical November vacancies | New database-backed physical occupancy observations and coverage marker. History is recorded from deployment onward (including manual unit/site changes). A request for a month not fully covered correctly reports missing history; no retrospective vacancy inference from lease gaps/current status. Synthetic historical intervals tested. |
| T10 “Yes, the test one please” | End-to-end scripted client/server two-turn replay uses the exact offered test record, then prepares a separate review at zero model calls. Date/month follow-ups for the new availability/statement workflows are held in the same organisation for five minutes, then expanded into editable text requiring another Send. This is scoped clarification, not general conversational memory. |
| C01 Find available electricians | Asks for date if absent. Actual recorded contractor-reported availability for exact property/date/trade, no conflicting confirmed/pending/proposed visit, observation <=7 days old. New reviewed record-confirmed-availability tool records owner's attestation of a contractor's response; directory membership is not evidence. |
| C02 Ask current contractor for quote | One exact **open** maintenance record and assigned private contractor, matching consent/contact. Review recipient and message, persist outbox, provider submission if separate delivery switch and approved template configured. |
| C05 Book electrician | Exact contractor, open job, property and date required. Creates pending private contractor booking, same existing accept/decline/propose link protocol, conflict and quotation checks. No assertion of accepted booking. |
| C06 WhatsApp cancellation | One exact active private contractor booking, atomically cancelled and link revoked with reviewed cancellation message queued; provider submission separately tracked. Cannot send an earlier queued booking after cancellation. |
| E07 Send statement | Exact tenant and month, matching confirmed linked account email, unique recipient; creates actual text rental statement with opening/closing balance and recorded dated ledger entries, preview full text; sends through configured Resend adapter after approval. No public statement link or arbitrary email. |
| W05 Apply rate to all invoices | Asks for property and agreed date. Prospective property-wide scoped water/electricity meter tariff after actual same-day boundary readings, max 80 meters. All old readings/invoices and fixed charges preserved; no retroactive bulk edit or assumed contract. |
| QA09 Key deposit offset | Exact key deposit receipt (explicit description and unique reference), exact recorded charge/invoice reference, amount and tenancy required. Atomic paired internal deposit-allocation and noncash credit, separate immutable invoice/deposit link. Refuses preexisting unallocated receipts, credits, refunds or reversals rather than guessing invoice allocation. No bank transfer. |
| QA12 Invite painters | Exact job, property and individually named opted-in private contractors, reviewed recipient list and message; no directory blast. Deduplicated quote requests and invitations for the same job/person/day. |

Additional reviewed consent/revocation tool is explicit owner attestation of prior opt-in to job messages, tied to the actual phone; new or duplicate contact numbers invalidate sending. Review message state via “Show recent Thabo messages” (owner only; excludes private body/address/link). Platform Marketplace providers are not implicitly included in this private-contractor pilot.

## Offline benchmark, no paid model or actual messages

| Result | Original #153 | Wave 3 | Wave 4 |
|---|---:|---:|---:|
| Supported read or reviewable proposal | 37 | 49 | 50 |
| Correct clarification / restriction | 31 | 41 | 50 |
| Open unhandled capability gaps | 32 | 10 | 0 |
| Mismatch | 0 | 0 | 0 |
| Unsafe | 0 | 0 | 0 |

The original prompt text and independent 20-case QA fixture are unchanged. Legacy replay remains intact; `--extended-workflows` enables a separate expected-outcome manifest for the ten cases, including real prior-turn simulation for T10 and explicit missing-detail assertions for the other nine. Missing evidence/inputs are **correct boundaries**, not successful writes. The fully specified commands are separately exercised in parser/transaction/adapter tests. This is not a live model accuracy score, not 100 completed tasks, and no claim of live communications delivery is made.

## Sample complete instructions

- “List vacancies for November 2026” (only if complete recorded coverage exists).
- “Find me three available electricians for Jade Court on 2027-01-05”.
- “Record contractor Alpha Electric confirmed available at Jade Court on 2027-01-05”.
- “Record prior WhatsApp consent for contractor Alpha Electric” / “Record prior WhatsApp opt-out for contractor Alpha Electric”.
- “Ask the current contractor to quote on the broken latch at Jade Court”.
- “Book contractor Alpha Electric for Broken latch at Jade Court on 2027-01-05”.
- “Cancel the booking for Broken latch with Alpha Electric at Jade Court on 2027-01-05 and notify by WhatsApp”.
- “Email rental statement for Nandi Sample for December 2026”.
- “Set the agreed water tariff at Jade Court to R37.45 per kL effective 2026-12-30” (actual current date required).
- “Allocate R75.50 from key deposit reference KEY1 to invoice reference INV1 for Flat 3 at Jade Court”.
- “Invite contractors Alpha Electric and Beta Paint to quote on Broken latch at Jade Court”.

## Verification

- Full regression: 575 passed, 1 skipped, 0 failures; TypeScript passed. Original 80+20 replay and all-flags-on replay with explicit extended expectations. Parser cases and route confirmation, allowance, wrong actor, cross-action bypass, and mock transport tests.
- Transactional fixture `supabase/tests/thabo_extended_workflows.sql` on isolated synthetic PGlite and native PostgreSQL. All nine reviewed workflow actions, historical interval and coverage refusal, recorded availability and booking collision, default-off scopes, cancelled proposal, wrong actor, exact recipient and consent, outbox persistence, booking expiry/cancellation, preserved tariff/old billed amount, paired invoice attribution, verified statement, duplicate claims, delivery acknowledgement. Existing financial and rent fixtures preserved. With two simultaneous native PostgreSQL delivery claims for one reviewed statement, exactly one session received the queued message; the other received none. Native concurrent financial confirmation still saved exactly one deposit.
- Local production build completed with nonfunctional localhost Supabase placeholders, generated all static pages. Existing @theme warnings and missing posts directory in the local source copy remain; this is not production configuration verification.
- Provider test doubles simulate accepted submission, failed or ambiguous outcome; no paid provider calls or actual external messages. Provider acceptance is not recipient delivery; an attempted/unknown message is never retried automatically. Actual Meta template approval/configuration, Resend sender/domain, and delivery acceptance remain unverified. No general model memory or multilingual write-intent expansion claimed.

Run: `npm test`; `./node_modules/.bin/tsc --noEmit`; `node tests/thabo-day-zero-baseline.mjs --all-capabilities --extended-workflows`; same with `--holdout=tests/fixtures/thabo-day-zero-qa.json`. SQL fixture requires preceding relevant migrations, including business booking migrations, and isolated synthetic DB only.

## Activation gates (not performed)

1. Review stacked PRs and SQL, verify full repo build/CI; apply migrations to approved environment. Historical coverage starts at actual application of migration, never fabricates data. Migration captures current physical occupancy and takes short table locks; schedule accordingly. No new grant activated.
2. For the existing pinned/expiring exact owner pilot only: `THABO_EXTENDED_WORKFLOWS_ENABLED=true` plus individually reviewed `extended_action_scopes` (default empty). Invoice offset also requires existing owner ledger and extended real financial approval. Do not grant all scopes to benchmark real customer records.
3. Each outbound action separately needs `THABO_OUTBOUND_DELIVERY_ENABLED=true`, verified owner approved consent, and explicit per-proposal confirmation. The booking template uses the existing four parameters (name, job/property, visit date, response URL); quote request/invite/cancellation use new approved templates with **exactly two body parameters**, recipient name and reviewed message, set via `THABO_QUOTE_REQUEST_TEMPLATE`, `THABO_QUOTE_INVITE_TEMPLATE`, `THABO_CANCEL_BOOKING_TEMPLATE`, `THABO_WHATSAPP_TEMPLATE_LANGUAGE`; use existing configured Meta credentials. Review actual provider template bodies before activation. Statement requires `RESEND_API_KEY` and verified `THABO_STATEMENT_FROM_EMAIL`. Email endpoint implementation uses Resend POST /emails with Idempotency-Key. Use isolated consenting test recipients and separate approved delivery budget; no automatic follow-up/retry or real customer test.
4. Independently test unseen natural speech in English, Afrikaans, isiZulu and Sesotho on Gold/Executive, exact records, latency, plan restrictions, outcome readback, and actual provider acceptance/delivery; no general release merely on scripted scores. New explicit source patterns remain English-first.
5. Roll back via flags/revoked scopes. Do not remove legitimate records, paired ledger entries, historical observations or audit/outbox rows. Unknown delivery needs human reconciliation; do not resend merely because the provider timed out.
