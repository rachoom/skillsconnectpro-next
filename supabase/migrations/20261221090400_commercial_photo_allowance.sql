-- Per-account, per-product image allowances; only callable by trusted server.
begin;
create function public.scp_reserve_commercial_photo(p_account_hash text,p_ip_hash text,p_plan_code text,p_monthly_budget_cents integer,p_reserve_cents integer)
returns jsonb language plpgsql set search_path='' as $$
declare
 m date:=(date_trunc('month',now() at time zone 'Africa/Johannesburg'))::date;
 allowance integer:=case p_plan_code when 'personal_gold_monthly' then 20 when 'growth_monthly' then 40 when 'property_gold' then 60 else 0 end;
 kind text:=case p_plan_code when 'personal_gold_monthly' then 'commercial_personal_photo' when 'growth_monthly' then 'commercial_contractor_photo' when 'property_gold' then 'commercial_property_photo' else 'invalid' end;
begin
 if allowance=0 or p_account_hash is null or p_account_hash !~ '^[a-f0-9]{64}$' then return jsonb_build_object('allowed',false,'reason','entitlement');end if;
 -- Same global budget lock as the main reservation function: quota and spend
 -- check happen in one transaction. Use the account identity, not shared IP,
 -- for the paid monthly quota; request routes separately rate-limit by IP.
 perform pg_advisory_xact_lock(hashtextextended('ai_budget:'||m::text,0));
 if (select count(*) from public.ai_usage_events where session_hash=p_account_hash and usage_kind=kind and status<>'released' and created_at >= (m::timestamp at time zone 'Africa/Johannesburg'))>=allowance then
  return jsonb_build_object('allowed',false,'reason','photo_limit');
 end if;
 return public.reserve_ai_usage(p_account_hash,p_account_hash,kind,true,100,100,86400,p_monthly_budget_cents,p_reserve_cents);
end $$;
revoke all on function public.scp_reserve_commercial_photo(text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.scp_reserve_commercial_photo(text,text,text,integer,integer) to service_role;
commit;
