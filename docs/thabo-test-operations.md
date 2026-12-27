# Thabo property operation pilot

This release extends the existing controlled account + workspace + designated test tenancy pilot. No new users are enrolled. Existing rent actions and AI budgets are unchanged. The existing expiring database grant and per-action role/module checks are mandatory at preparation and confirmation.

Supported local requests (no model call):
- Generate a statement for my test tenant
- Create a test maintenance request for my test tenant: Leaking kitchen tap
- Register a test tenant named Naledi Demo
- Add a test unit named Flat 9 with rent R4500
- Record a test expense of R150 for Replacement tap

The statement uses the authorised existing document. Writes are single-action, test-labelled only; previews do not write property records. A database-owned proposal expires in 10 minutes, requires confirmation, and stores the saved ID atomically. Repeated confirmations return the previous record. Duplicate checks block matching test records. New tenants have no contact information or portal access, units are vacant residential, maintenance is planned and self-managed, expenses are general current-date records only. No payments, contractor assignments, messages, invitations or lease creation. Synthetic data saved in live may appear in portfolio reports: remove or void through authorised manual processes when testing is concluded.

Staging transaction regression: tests/sql/thabo-test-operations-staging.sql (never run on production). It creates synthetic data in a transaction and rolls back all fixture and action records. It checks all four actual writes, statement scope, duplicate, cancellation, replay, user permission and table/RPC privileges. API mock tests run with npm test. Human pilot must independently check the record in the workspace after each confirmation.
