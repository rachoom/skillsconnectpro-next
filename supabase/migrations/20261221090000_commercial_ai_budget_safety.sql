-- Staging release candidate. Do not apply to production before release gates pass.
begin;
create table if not exists public.ai_usage_test_allowances (
  ip_hash text primary key check (ip_hash ~ '^[a-f0-9]{64}$'),
  extra_requests integer not null check (extra_requests between 1 and 8),
  extra_photos integer not null check (extra_photos between 0 and 3),
  expires_at timestamptz not null,
  reason text not null
);

alter table public.ai_usage_test_allowances enable row level security;
revoke all on public.ai_usage_test_allowances from public, anon, authenticated;
grant select, insert, update, delete on public.ai_usage_test_allowances to service_role;


alter table public.ai_usage_months add column if not exists budget_cents integer not null default 50000 check (budget_cents between 100 and 50000);
create table public.scp_ai_budget_alerts (
 month_start date not null,
 threshold integer not null check (threshold in (80,90,100)),
 spent_cents bigint not null check (spent_cents>=0),
 budget_cents integer not null check (budget_cents between 100 and 50000),
 created_at timestamptz not null default now(),
 primary key(month_start,threshold)
);
create table public.scp_ai_budget_requests (
 id uuid primary key default gen_random_uuid(),
 month_start date not null,
 requested_cents integer not null check (requested_cents between 100 and 10000000),
 reason text not null check (length(trim(reason)) between 5 and 500),
 status text not null default 'pending' check (status in ('pending','reviewed','declined')),
 created_at timestamptz not null default now()
);
create unique index scp_ai_budget_one_pending on public.scp_ai_budget_requests(month_start) where status='pending';
alter table public.scp_ai_budget_alerts enable row level security;
alter table public.scp_ai_budget_requests enable row level security;
revoke all on public.scp_ai_budget_alerts,public.scp_ai_budget_requests from public,anon,authenticated;
grant select,insert on public.scp_ai_budget_alerts,public.scp_ai_budget_requests to service_role;

-- Durable, deduplicated in-app alerts. Triggered by reservation AND settlement,
-- including when actual spend exceeds the estimate. No outbound messages.
create function public.scp_capture_ai_budget_alerts() returns trigger
language plpgsql set search_path='' as $$
begin
 insert into public.scp_ai_budget_alerts(month_start,threshold,spent_cents,budget_cents)
 select new.month_start,t,new.settled_cents::bigint+new.reserved_cents,new.budget_cents
 from unnest(array[80,90,100]) as t
 where (new.settled_cents::bigint+new.reserved_cents)*100>=new.budget_cents::bigint*t
 on conflict(month_start,threshold) do nothing;
 return new;
end $$;
revoke all on function public.scp_capture_ai_budget_alerts() from public,anon,authenticated;
grant execute on function public.scp_capture_ai_budget_alerts() to service_role;
create trigger scp_ai_budget_alert after insert or update on public.ai_usage_months
for each row execute function public.scp_capture_ai_budget_alerts();

create or replace function public.reserve_ai_usage(
  p_session_hash text,
  p_ip_hash text,
  p_usage_kind text,
  p_has_image boolean,
  p_session_limit integer,
  p_image_limit integer,
  p_window_seconds integer,
  p_monthly_budget_cents integer,
  p_reserve_cents integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_month date := (date_trunc('month', now() at time zone 'Africa/Johannesburg'))::date;
  v_started timestamptz := now() - make_interval(secs => p_window_seconds);
  v_count integer;
  v_image_count integer;
  v_reserved integer;
  v_settled integer;
  v_id uuid;
  v_extra_sessions integer := 0;
  v_extra_images integer := 0;
begin
  if p_monthly_budget_cents is null or p_reserve_cents is null or p_session_hash is null or p_ip_hash is null or p_usage_kind is null or p_session_limit is null or p_image_limit is null or p_window_seconds is null or p_has_image is null or p_session_hash !~ '^[a-f0-9]{64}$' or p_ip_hash !~ '^[a-f0-9]{64}$'
    or p_usage_kind !~ '^[a-z_]{1,40}$'
    or p_session_limit not between 1 and 100
    or p_image_limit not between 0 and 100
    or p_window_seconds not between 60 and 2592000
    or p_monthly_budget_cents not between 100 and 50000
    or p_reserve_cents not between 1 and 10000 then
    raise exception 'Invalid AI usage guard configuration';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_budget:' || v_month::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('ai_session:' || p_usage_kind || ':' || p_session_hash, 0));

  if p_usage_kind = 'customer_project' then
    select extra_requests, extra_photos
      into v_extra_sessions, v_extra_images
      from public.ai_usage_test_allowances
      where ip_hash = p_ip_hash and expires_at > now();
    v_extra_sessions := coalesce(v_extra_sessions, 0);
    v_extra_images := coalesce(v_extra_images, 0);
  end if;

  select count(*) into v_count
  from public.ai_usage_events
  where usage_kind = p_usage_kind
    and created_at >= v_started
    and status <> 'released'
    and (session_hash = p_session_hash or ip_hash = p_ip_hash);
  if v_count >= p_session_limit + v_extra_sessions then
    return jsonb_build_object('allowed', false, 'reason', 'session_limit');
  end if;

  if p_has_image then
    select count(*) into v_image_count
    from public.ai_usage_events
    where usage_kind = p_usage_kind
      and has_image = true
      and created_at >= v_started
      and status <> 'released'
      and (session_hash = p_session_hash or ip_hash = p_ip_hash);
    if v_image_count >= p_image_limit + v_extra_images then
      return jsonb_build_object('allowed', false, 'reason', 'photo_limit');
    end if;
  end if;

  insert into public.ai_usage_months as months (month_start, budget_cents)
    values (v_month, p_monthly_budget_cents)
    on conflict (month_start) do update set updated_at = now(), budget_cents = excluded.budget_cents
    returning reserved_cents, settled_cents into v_reserved, v_settled;
  if v_reserved + v_settled + p_reserve_cents > p_monthly_budget_cents then
    return jsonb_build_object('allowed', false, 'reason', 'monthly_budget');
  end if;

  insert into public.ai_usage_events (session_hash, ip_hash, usage_kind, has_image, reserved_cents)
    values (p_session_hash, p_ip_hash, p_usage_kind, p_has_image, p_reserve_cents)
    returning id into v_id;
  update public.ai_usage_months
    set reserved_cents = reserved_cents + p_reserve_cents, updated_at = now()
    where month_start = v_month;

  return jsonb_build_object('allowed', true, 'reservation_id', v_id);
end $$;

revoke all on function public.reserve_ai_usage(text,text,text,boolean,integer,integer,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.reserve_ai_usage(text,text,text,boolean,integer,integer,integer,integer,integer) to service_role;
CREATE OR REPLACE FUNCTION public.settle_ai_usage(p_reservation_id uuid, p_settled_cents integer, p_input_tokens integer, p_output_tokens integer, p_model text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_event public.ai_usage_events%rowtype;
  v_month date;
  v_actual integer;
begin
  if p_reservation_id is null or p_settled_cents is null or p_input_tokens is null or p_output_tokens is null or p_settled_cents < 0 or p_input_tokens < 0 or p_output_tokens < 0
    or coalesce(length(p_model), 0) > 100 then
    raise exception 'Invalid AI usage settlement';
  end if;
  select * into v_event from public.ai_usage_events where id = p_reservation_id for update;
  if not found then return false; end if;
  if v_event.status <> 'reserved' then return true; end if;
  v_month := (date_trunc('month', v_event.created_at at time zone 'Africa/Johannesburg'))::date;
  perform pg_advisory_xact_lock(hashtextextended('ai_budget:' || v_month::text, 0));
  v_actual := p_settled_cents;
  update public.ai_usage_events
    set status = 'settled', settled_at = now(), settled_cents = v_actual,
        input_tokens = p_input_tokens, output_tokens = p_output_tokens, model = p_model
    where id = p_reservation_id;
  update public.ai_usage_months
    set reserved_cents = greatest(0, reserved_cents - v_event.reserved_cents),
        settled_cents = settled_cents + v_actual, updated_at = now()
    where month_start = v_month;
  return true;
end $function$

;
revoke all on function public.settle_ai_usage(uuid,integer,integer,integer,text) from public,anon,authenticated;
grant execute on function public.settle_ai_usage(uuid,integer,integer,integer,text) to service_role;
-- Report initial state where last reservation predates the migration.
update public.ai_usage_months set budget_cents=50000 where month_start=(date_trunc('month',now() at time zone 'Africa/Johannesburg'))::date;
commit;
