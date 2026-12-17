-- Index the new booking relationship keys for faster organisation-scoped lookups.
create index if not exists business_booking_request_fk_idx on public.business_bookings(request_id,organisation_id);
create index if not exists business_booking_contractor_fk_idx on public.business_bookings(contractor_id,organisation_id) where contractor_id is not null;
create index if not exists business_booking_created_by_fk_idx on public.business_bookings(created_by);
