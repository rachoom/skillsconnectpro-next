-- Staging-tested candidate; not an automatic migration.
begin;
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
  if p_reservation_id is null or p_settled_cents < 0 or p_input_tokens < 0 or p_output_tokens < 0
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
revoke all on function public.settle_ai_usage(uuid,integer,integer,integer,text) from public, anon, authenticated;
grant execute on function public.settle_ai_usage(uuid,integer,integer,integer,text) to service_role;
commit;
