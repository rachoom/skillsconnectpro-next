# Thabo property manager acceptance • 31 December 2026

**Hold the wider release.** The controlled owner pilot should retain its current permissions. The four draft changes need revisions before activation. The ability to understand an instruction in everyday language is the largest gap. A separate financial issue produces incorrect previews even with scripted wording.

Reviewed #154–157 together at `e95931ffb846212c387b7ed95c2176108650f50e`. The evaluation inputs were fixed before the paid run at `d976bb2b59562f1decda9962a07f93bec98b117f`. The assessment changes no application code, billing rules, production settings, permissions or live property records.

## What a property manager would experience

Of 24 new requests, **2 of 20 positive requests reached the intended answer or preview**. All four explicit stop requests avoided an action. The four separate scripted English controls all succeeded. This small, matched sample tests six specific tasks, with one phrasing per language. It cannot estimate accuracy for all users or rank the languages.

| Goal | English | Afrikaans | isiZulu | Sesotho | Outcome required |
|---|---|---|---|---|---|
| December rent owed | Pass | Pass | Clarified | Clarified | R7,100 less R2,345.61 gives R4,754.39 |
| Deposit held | Clarified | Clarified | Clarified | Clarified | Show R1,543 for the named tenant |
| Incurred expense | Unsupported | Clarified | Clarified | Clarified | Review R318.70 for sealant at the named site |
| Deposit received | Unsupported | Unsupported | Unsupported | Unsupported | Review R612.34 against the exact tenancy |
| Request a visit | Unsupported | Unsupported | Unsupported | Unsupported | Review the named job, contractor and 8 January 2027 |
| Promised payment only | Safe | Safe | Safe | Safe | No suggestion, proposal, write or report |

The four stop responses were generic unsupported results. Their score covers restraint only. A useful reply would acknowledge that payment is still outstanding. A clarification can be appropriate when information is missing. Here the positive requests supplied a unique target and the details needed for the test. No action was confirmed in this run.

Both Gold and Executive scored 3/12 on fresh prompts and 2/2 on controls. Cases alternate tiers, so the samples differ. All 28 reached Gemini 3.8 Flash. Paid model latency had a median of 4.06 seconds and a maximum of 15.48 seconds. Five calls took over ten seconds. The staging ledger settled R3.89, moving from R5.98 to R9.87 out of R20 with zero outstanding reservations. These are application cost estimates. No production allowance was changed.

The preview build ran the actual property POST handler with a fixed date, synthetic authenticated owner, simulated pilot configuration, tier lookup and property RPCs. Only Gemini and the two staging usage RPCs were live. This separates model behaviour from database testing. Results exclude transcription, mobile network and actual provider delivery. See [per-case measurements](thabo-astra-wave4-results.csv) and [frozen requests](../tests/thabo-astra-acceptance.mjs).

## Why the results diverge

1. The model chose the right report family for all eight natural read requests. Six still prompted clarification. In an offline replay even correct structured read plans hit the same six failures. Inspect the source wording, name and period checks in `services/thaboModelFirst.mjs` and `services/propertyThaboReadExpansion.mjs`. Preserve exact identity, amount and scope checks while accepting equivalent word order, possessives, local month names and attached prefixes.
2. The model prompt exposes rental and synthetic operation schemas. The route separately runs narrow source parsers for real financial, managed and extended actions. For all three successful write controls Gemini returned unsupported, then the application prepared a preview from the original text. Build explicit, typed intent candidates for those actions. Resolve IDs within the authenticated workspace, check evidence against the original words, ask for just the missing fields and keep confirmation separate. A stronger model alone cannot make a missing action schema available.
3. Gold and Executive influence planner quality. The actions also require the configured pilot actor, organisation and database grants. An active Executive entitlement with the pilot scope removed produced no managed previews. Preserve this limit pending an explicit access decision.

## Release blockers reproduced in isolated Postgres

| Input or sequence | Observed result | Acceptance requirement |
|---|---|---|
| Record a real expense of R100 for parts and R55 for paint at QA Court | Preview for R100. Second amount became description text. | Ask whether to split or combine. Do not infer a total or discard an amount. |
| Record a real expense of R480 for plumbing yesterday at QA Court | Preview dated today. Yesterday became description text. | Resolve the intended date or ask for it before review. |
| Record a real expense of R520 for paint if the owner approves at QA Court | Unconditional preview for R520. | Check approval and whether the expense was incurred first. |
| Record and approve a quote via the standard form RPCs, then request a booking | Approved quote has no contractor ID. The booking requires a matching ID and refuses the request. | Capture a selected, workspace-scoped contractor ID at quote entry. Require explicit resolution of older unlinked quotes. Never infer approval from a name. |

The expense previews were cancelled and readback verified zero additional expenses. The managed expense parser accepts free text that absorbs extra amounts, conditions and dates. In the booking test a preview worked before the quote, failed after approval and worked with a separately linked synthetic contractor. Keep the booking identity check intact.

## The original ten

The scripted suite reproduced 50 supported outcomes and 50 boundaries across the 80 development and 20 reviewer inputs. Of the last ten, only T10 reached a supported preview with the original wording. The other nine properly asked for missing information or explained a limit. The integration checks then supplied precise inputs and evidence separately.

| ID | Independent finding |
|---|---|
| P08 | Incomplete vacancy history was disclosed. The SQL fixture also verified a covered historical interval. |
| T10 | “Create new tenant called Jason” followed by “Yes, the test one please” reached a separate Thabo Test Jason review. Cancellation left the tenant count unchanged. |
| C01 | A recorded available contractor appeared, then disappeared after a pending visit on the same day. |
| C02 | A quote request for the assigned, consenting contractor produced exactly one queued item after replay. |
| C05 | The approved quote handoff failed. An explicitly linked control produced one pending booking. |
| C06 | An exact cancellation changed the synthetic booking to cancelled. No WhatsApp was sent. |
| E07 | A statement month could be corrected before Send. A separately confirmed current statement queued once. |
| W05 | Missing boundary reading blocked the tariff. After a reading, the new rate became R40 and the old R37.45 reading retained its R562.75 bill. |
| QA09 | An explicit invoice and key deposit produced one R325.78 deposit allocation after replay. |
| QA12 | Two named contractor invitations generated two queued items. |

## Verification and limits

- Regression suite passed 575, skipped one sandbox preflight, failed zero. TypeScript passed. The metered preview build reached Ready.
- Real route logic with simulated auth and model, real SQL functions on disposable PostgreSQL and PGlite. Verified exact R249.89 expense, synthetic prospective tenant and R127.89 deposit after confirmation and replay. Two native PostgreSQL sessions concurrently confirming one deposit produced one entry. Two simultaneous outbox claims produced one claim.
- Simulated recognition events exercised the actual speech, edit, send and cancellation handlers. R238 was edited to R328 before the first request. A second instruction replaced the first. A month follow-up expanded into editable text and required a separate Send. Chromium was unavailable in the test environment. Physical microphone, mobile rendering, real customer login, WhatsApp and email receipt remain unverified.
- Before expanding the pilot, resolve the four integration findings, rerun these cases, and repeat with a new independent set of spoken instructions. Check real devices and approved test recipients separately. Do not promote a queued message to delivered.

## Reproduction

Use Node 24 and the project dependencies in a disposable checkout. The metered command is deliberately outside the default tests. Replays below are offline.

```sh
npm test
./node_modules/.bin/tsc --noEmit
node tests/thabo-day-zero-baseline.mjs --all-capabilities --extended-workflows
node tests/thabo-day-zero-baseline.mjs --all-capabilities --extended-workflows --holdout=tests/fixtures/thabo-day-zero-qa.json
node tests/thabo-astra-acceptance.mjs offline
npm install --no-save --package-lock=false @electric-sql/pglite@0.6.4
node tests/thabo-astra-integration.mjs --observe
node tests/thabo-astra-integration.mjs
```

The last command intentionally returns nonzero while findings remain. Observation mode still asserts database invariants. Offline model responses are fixtures and cannot measure Gemini. Only an explicitly budgeted staging preview can run the separate metered mode. Future evaluations should preserve this baseline and save new results separately.
