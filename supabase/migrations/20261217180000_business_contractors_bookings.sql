
-- Contractor bookings are separate from request progress and never imply a message was sent.
create table if not exists public.business_bookings (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null references public.business_organisations(id) on delete cascade,
 request_id uuid not null,
 contractor_id uuid,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 notes text not null default '',
 status text not null check (status in ('diary','pending','confirmed','declined','proposed','cancelled')),
 delivery_status text not null default 'not_requested'
   check (delivery_status in ('not_requested','manual_required','sent','failed')),
 delivery_message_id text,
 response_token_hash text unique,
 token_expires_at timestamptz,
 proposed_starts_at timestamptz,
 proposed_notes text,
 responded_at timestamptz,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours'),
 check (status <> 'pending' or (contractor_id is not null and response_token_hash is not null)),
 foreign key(request_id,organisation_id) references public.business_requests(id,organisation_id),
 foreign key(contractor_id,organisation_id) references public.business_contractors(id,organisation_id)
);
create index if not exists business_bookings_request_idx on public.business_bookings(organisation_id,request_id,created_at desc);
create index if not exists business_bookings_pending_idx on public.business_bookings(token_expires_at) where status='pending';
alter table public.business_bookings enable row level security;
revoke all on public.business_bookings from public, anon, authenticated;
grant select on public.business_bookings to authenticated;
do $ begin
 if not exists (select 1 from pg_policies where schemaname='public' and tablename='business_bookings' and policyname='business_bookings_member_read') then
  create policy business_bookings_member_read on public.business_bookings
   for select to authenticated using (public.business_role(organisation_id) is not null);
 end if;
end $;
-- All mutations use protected server endpoints after membership verification.
-- No anonymous or browser-side writes, including through public RPCs.
