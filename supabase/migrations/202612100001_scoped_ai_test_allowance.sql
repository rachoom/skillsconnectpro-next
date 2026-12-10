-- A short-lived, server-only testing allowance. Existing usage and spend
-- continue to be recorded. Expiry restores the normal guard automatically.
create table public.ai_usage_test_allowances (
  ip_hash text primary key check (ip_hash ~ '^[a-f0-9]{64}$'),
  extra_requests integer not null check (extra_requests between 1 and 8),
  extra_photos integer not null check (extra_photos between 0 and 3),
  expires_at timestamptz not null,
  reason text not null
);

alter table public.ai_usage_test_allowances enable row level security;
revoke all on public.ai_usage_test_allowances from public, anon, authenticated;
grant select, insert, update, delete on public.ai_usage_test_allowances to service_role;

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
  if p_session_hash !~ '^[a-f0-9]{64}$' or p_ip_hash !~ '^[a-f0-9]{64}$'
    or p_usage_kind !~ '^[a-z_]{1,40}$'
    or p_session_limit not between 1 and 100
    or p_image_limit not between 0 and 100
    or p_window_seconds not between 60 and 2592000
    or p_monthly_budget_cents not between 100 and 1000000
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

  insert into public.ai_usage_months as months (month_start)
    values (v_month)
    on conflict (month_start) do update set updated_at = now()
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
