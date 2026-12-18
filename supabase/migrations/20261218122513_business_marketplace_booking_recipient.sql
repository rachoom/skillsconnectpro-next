-- Existing private contractor bookings remain unchanged. A booking may instead target one approved SCP provider.
alter table public.business_bookings
 add column if not exists marketplace_provider_id integer,
 add column if not exists marketplace_provider_name text;
alter table public.business_bookings drop constraint if exists business_bookings_check1;
alter table public.business_bookings add constraint business_bookings_pending_recipient_check
 check(status <> 'pending' or ((contractor_id is not null or marketplace_provider_id is not null) and response_token_hash is not null));
alter table public.business_bookings add constraint business_bookings_marketplace_recipient_check
 check (marketplace_provider_id is null or (marketplace_provider_id > 0 and contractor_id is null and marketplace_provider_name is not null and length(trim(marketplace_provider_name)) between 1 and 140 and status <> 'diary'));
-- Prevent duplicate pending/proposed requests to the same provider for one job. Confirmed visits remain repeatable after completion.
create unique index business_bookings_marketplace_open_idx on public.business_bookings(organisation_id,request_id,marketplace_provider_id)
 where marketplace_provider_id is not null and status in ('pending','proposed');
-- Existing RLS and service-only writes continue to apply. No provider phone number is stored or exposed.
