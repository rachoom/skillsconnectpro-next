# Google-only quality-first AI router

The API selects a model on the server; clients cannot request model IDs. No OpenAI credential is required. The initial policy uses the Gemini models already configured in this repository. Relative quality is a working hypothesis, not a measured benchmark.

| Task | Starting model | Promotion / reasoning |
| --- | --- | --- |
| Explicit short trade lookup | 3.5 Flash-Lite | Any ambiguity, unfamiliar wording, multilingual input or photo -> 3.8 Flash LOW |
| Bounded single-trade estimate / intake | 3.6 Flash MINIMAL | Photo, floor plan, prior answers, uncertain or complex wording -> 3.8 Flash MEDIUM |
| Estimates that fail validation | 3.8 Flash MEDIUM | At most one retry from 3.6, after a separate budget and quota reservation; otherwise show the existing incomplete-estimate notice |
| Thabo conversation | 3.8 Flash LOW | Photo, history or complex request -> MEDIUM; same model across tool rounds |
| Business / property advisory | 3.8 Flash MEDIUM | Existing deterministic record answers remain first; no model writes records |
| Card OCR / legacy general AI | 3.8 Flash LOW | No downgrade, preserve existing output contract |
| Live voice (preview only) | Existing Gemini 4 Live | Existing separate session allowance and feature flag |

Cost is secondary to quality, subject to the R500 platform ceiling. Each provider call or bounded conversation tool loop reserves estimated spend using existing atomic ledger and session limits. Thinking tokens are included in settlement. The accompanying migration removes the old settlement clamp so overages are visible. Reservations are conservative estimates, not a guarantee of Google's actual bill; the ledger will block subsequent calls if actual estimated spend exceeds the ceiling. Production fails closed when the guard is unavailable; development may explicitly disable it. Existing 60/80/100% reporting remains based on settled plus reserved amounts. Cache keys for estimates/intake include the policy version; valid stronger retry results are cached under the initial request key.

Router logs contain only policy version, task, model, reason and thinking level, never message text, images or account IDs. The usage ledger records the actual model for each settlement. Deterministic financial calculations, authentication, tool permissions, response validation and guided fallbacks remain in their existing feature code.

## Release evaluation

Before promoting to production, run a controlled preview evaluation with consented or synthetic fixtures and compare with the old assignments. Score correctness, completeness, instruction following, language fidelity, safety and structured validity; use price/latency only as tie-breakers when quality is comparable. Include isiZulu and Sesotho requests, mixed language, ambiguous trade searches, blurry cards, photo estimates, floor plans, conflicting project details, missing workspace records and exact financial figures. No provider calls are needed for the unit tests. Run the full test/build and apply the settlement migration before promoting the router.

The router uses rules, not a learned classifier. Expand its bounded vocabulary only with measured evidence; avoid routing ambiguous requests down to Lite. No live quality or latency benchmark is implied by passing routing tests.
