# Day Zero release checks

This branch needs both application code and database changes. Keep it off production until the following checks pass on a release candidate.

## Prepare an isolated candidate

1. Confirm the preview uses an isolated Supabase project for both user and server access. Disable external invitation dispatch, customer email, paid AI and live checkout. Use separate synthetic manager, finance, tenant and approved provider accounts.
2. Check migration history before applying changes. The provider document migration 20261222001000 is shared with PR #125. Reconcile existing installations and apply it once. Apply 20261222230000 for request, financial and AI integrity, then 20261222231000 for in-app quotations and 20261224090000 for assigning an existing request. Then apply 20261224120000 for agreed visits, dates and linked job outcomes, followed by 20261224121000 for same-day cancellations. Before promotion, reconcile any existing open linked jobs against confirmed bookings and cancelled repairs. The migration does not rewrite historical records. Review existing subscription work separately before integrating billing changes.
3. Run supabase/tests/day_zero_release_preflight.sql. Any CHECK REQUIRED result needs investigation. PRESENT checks prerequisites only. Compare the actual deployed payment and AI routines with the intended release. The verified payment function is defined by migration 20261213070526. A recurring sandbox handler alone does not cover it.
4. Confirm the provider directory schema against the real release contract. On 24 December the isolated staging directory was extended using production schema metadata for public identity fields. Existing stubs remain unapproved or inactive. An anonymous read is limited to approved active public profiles and approved public columns. The exchange suite still supplies fields temporarily for other staging installations. Scheduling also reads the provider category and phone. Leave live sending disabled while checking the booking directory.

## Verify the release

Run npm test and npm run build with the locked dependencies. Run the following SQL files individually in isolated staging with stop-on-error enabled. Each test opens a transaction and rolls it back. Clear a failed transaction before continuing.

- supabase/tests/day_zero_integrity.sql covers cancellation, approval queue, invoice and payment totals and AI settlement.
- supabase/tests/maintenance_exchange.sql checks role visibility, duplicate actions, an approved provider, a pending booking, single-use confirmation, late replies after cancellation, completion, invoice review and closure. The booking writes reproduce the database part of the service flow without sending a WhatsApp message.
- supabase/tests/day_zero_payment.sql exercises a synthetic lead pack at the database boundary. Separately test the signed PayFast sandbox callback, replay, renewals and entitlements using sandbox-only accounts.

Verify with two independent browser sessions on desktop and mobile. Create a maintenance request as a tenant. In the manager session open that same request and select an approved SCP provider from Choose contractor. Also test selecting a provider at creation on a manager-created request. Open the request and choose Request quotation. Enter only the scope intended for the provider. Refresh the provider's Business Tools inbox, submit an itemised quote and approve it in the manager session. Verify the appointment date after a confirmed booking. Verify rejected offers cannot create jobs. Complete the approved job, prepare and submit an invoice, review it as owner or finance and close the repair. Check both sessions after reload. Confirm no payment is created by invoice review.

A quote request updates the SCP inbox only. Appointment invitations are a separate delivery flow. Use a controlled recipient and sandbox channel for delivery tests. PDF sharing uses the device share sheet or a download. Verify the recipient actually receives a readable PDF, including long text, on a phone. Check navigation, keyboard overlap, theme contrast and screen-reader labels. Confirm staging and production change approvals separately.

## Visit and cancellation retest

Use a controlled manager account and the approved linked provider. In Contractor scheduling choose a future date and Record agreed SCP visit. Confirm only a date agreed outside the app. This action sends no message. Verify a single scheduled visit on the property dashboard and a date without private notes in the linked tenant portal. Create the approved job and verify that the provider cannot override the date or complete early. Cancel the appointment and agree another date. Check all three views after reload. Cancel the entire repair and verify the provider sees a cancelled job with no completion control.

Repeat on a fresh request with today's date in South Africa. The provider must complete the job before the manager can complete the repair. Verify invoice submission, review and closure. Test real delivery separately using a sandbox destination.
