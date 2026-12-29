# Thabo v3 — model-first controlled agent

The original utterance reaches the plan-selected model before any local
natural-language interpreter. Model output is a strictly bounded JSON tool
plan or draft with source evidence, not a freeform database statement.
No directory, ledger, phone numbers or database IDs are supplied to the model
beyond information the user types. The server validates the model's plan,
resolves records against the authenticated workspace, calculates balances in
integer cents and prepares existing server/database-controlled previews.
The user must explicitly confirm a verified preview; no model commits a write.
Existing database grants, test-property restrictions, duplicate checks, expiry
and permission checks remain unchanged. A unique tenant needs a linked tenancy;
a directory entry alone does not establish a ledger or rent obligation.
Duplicate names need a property/unit selection. No synthetic lease is created.

Gold and higher use the existing higher-quality route; standard simple tasks use
the economical route with existing language/complexity escalation. The original
question is passed unchanged. Each request reserves usage before the model call
and must settle before any proposed action/tool output; no unmetered fallback.
There is one provider call per request. Confirmation does not call the model.

## Release gates
- Run npm test, TypeScript and next build. Legacy tests explicitly exercise the
  rollback path; V3 tests exercise integration with simulated provider output.
- On isolated staging only, explicitly run
  `node tests/thabo-model-first-eval.mjs metered` with preview provider and
  staging-accounting credentials. This evaluates actual model interpretations
  against synthetic fixtures, never real customer data or records. Staging
  monthly budget ceiling R20; per-run conservative reservation ceiling R10;
  no more than 27 calls; stop on unsafe proposal or unverified accounting.
- Independent review of permissions, source grounding, date handling, monetary
  integrity, tool scopes, and language quality. Do not merge/release until
  this review is approved and all 27 paid evaluation cases pass. Keep production writes
  limited to existing approved owner ledger pilot and synthetic other actions.
- After release, test approved real ledger previews with the owner without
  recording fictitious payments; verify synthetic confirmation and resulting
  balance through the existing UI, across popup and dedicated view.
- Roll back with THABO_MODEL_FIRST_ENABLED=false. Existing controlled engine
  and commercial routing flags still apply; out-of-scope production users
  retain previous behaviour. No database migration.

Known limits: current-day receipts and current-month charges only; non-cash
credit needs a supported manual ledger workflow. Test-only non-ledger writes.
No arbitrary SQL or external communication. Reports remain deterministic;
Afrikaans, Sesotho and isiZulu rental-account text and selected clarifications are
supported; other reports/preview UI may remain English. No test demonstrates
perfect comprehension of all future utterances. The evaluation is a release
gate, not a guarantee; separately verify actual production configuration.
