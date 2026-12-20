# Commercial release gates
Production inspection 2026-12-20 confirmed settle_ai_usage clamps reported cost to reservation. Do not treat ledger totals as reconciled invoices.
Before activation:
- Inspect all callers for additional cost clamping and estimated token pricing.
- In staging, replace settlement clamp with full reported cost, preserving service-role-only access, atomic month locking and idempotence. Test over-reservation settlement, duplicate settlement, release, month rollover and concurrent reservations. Bound upstream requests conservatively; settlement cannot undo provider charges.
- Reconcile provider invoices, including voice and vision, before claiming actual cost.
- Production plans currently contain free, basic_30 (2900 cents), project_pass_90 (7900 cents). Checkout reads database price. Version new purchases and preserve pending transaction amounts and existing entitlements.
- Both payment transaction tables had zero COMPLETE rows at inspection. Do not infer bank balances or all revenue from this.
- Verify recurring PayFast checkout and notifications, cancellation, refunds, duplicate events, renewal and failed payment in sandbox.
- Compute revenue-funded capacity from reconciled net collections, not initiated payments or lifetime gross. Reserve full pass obligations and exclude taxes, refunds and unrelated revenue.
- Keep existing R500 validation ceiling and explicitly separate owner-funded pilot capacity from revenue-funded capacity; zero collections must not silently disable existing free service.
- Do not activate proposed image allowances or advertise untested capabilities until benchmarked.
