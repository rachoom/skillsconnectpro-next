-- Opt-in owner-only expansion of the existing expiring pilot. No grant is
-- activated by this migration. The synthetic operations gate is unchanged.
begin;
alter table public.pm_thabo_rent_pilot_grants
 add column owner_ledger_enabled boolean not null default false;

create function public.pm_thabo_owner_ledger_enabled(p_org uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
  select 1 from public.pm_thabo_rent_pilot_grants g
  join public.business_memberships m on m.organisation_id=g.organisation_id and m.user_id=g.actor_id
  join public.pm_workspaces w on w.organisation_id=g.organisation_id
  where g.organisation_id=p_org and g.actor_id=auth.uid() and g.enabled
   and g.owner_ledger_enabled and g.expires_at>now() and g.test_tenancy_id is not null
   and m.role='owner' and 'property'=any(w.modules) and 'rent'=any(w.modules)
 )
$$;
revoke all on function public.pm_thabo_owner_ledger_enabled(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_owner_ledger_enabled(uuid) to authenticated;

-- Check the particular actor + organisation at preparation AND confirmation.
-- The existing grant is locked by require_rent_pilot. Lock the owner role as
-- well; the private transaction checks active tenancy, modules, balance and
-- exact recorded amounts. The synthetic check is never relaxed for other tools.
create function public.pm_thabo_check_ledger_target(p_org uuid,p_tenancy uuid,p_name text)
returns void language plpgsql security definer set search_path='' as $$
declare v_test uuid; v_owner boolean;
begin
 select test_tenancy_id,owner_ledger_enabled into v_test,v_owner
 from public.pm_thabo_rent_pilot_grants
 where organisation_id=p_org and actor_id=auth.uid() and enabled and expires_at>now() for share;
 if not found or v_test is null then
  raise exception 'Thabo rental pilot access is not enabled for this account.';
 end if;
 if p_tenancy=v_test or not v_owner then
  perform public.pm_thabo_check_test_tenant(p_org,p_tenancy,p_name);
  return;
 end if;
 perform 1 from public.business_memberships where organisation_id=p_org and user_id=auth.uid() and role='owner' for share;
 if not found then raise exception 'During this pilot, rental actions are restricted to the designated test tenant.';end if;
 if not exists(select 1 from public.pm_tenancies where organisation_id=p_org and id=p_tenancy) then
  raise exception 'Active tenancy unavailable';
 end if;
end $$;
revoke all on function public.pm_thabo_check_ledger_target(uuid,uuid,text) from public,anon,authenticated,service_role;

create or replace function public.pm_thabo_prepare_rent(p_org uuid,p_tenancy uuid,p_rent bigint,p_receipt bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_name text; v_preview jsonb; v_test uuid;
begin
 v_name:=public.pm_thabo_require_rent_pilot(p_org);
 perform public.pm_thabo_check_ledger_target(p_org,p_tenancy,v_name);
 v_preview:=public.pm_thabo_prepare_rent_internal(p_org,p_tenancy,p_rent,p_receipt);
 select test_tenancy_id into v_test from public.pm_thabo_rent_pilot_grants
 where organisation_id=p_org and actor_id=auth.uid();
 if (v_preview->>'tenancyId')::uuid is distinct from p_tenancy or
    (p_tenancy=v_test and lower(btrim(v_preview->>'tenant')) is distinct from lower(btrim(v_name))) then
  raise exception 'During this pilot, rental actions are restricted to the designated test tenant.';
 end if;
 return v_preview;
end $$;

create or replace function public.pm_thabo_finish_rent(p_org uuid,p_id uuid,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_name text; v_tenancy uuid; v_snapshot jsonb; v_test uuid;
begin
 v_name:=public.pm_thabo_require_rent_pilot(p_org);
 select tenancy_id,snapshot into v_tenancy,v_snapshot from public.pm_thabo_rent_actions
 where id=p_id and organisation_id=p_org and actor_id=auth.uid() for update;
 if not found then raise exception 'Action unavailable';end if;
 if p_confirm is true then
  perform public.pm_thabo_check_ledger_target(p_org,v_tenancy,v_name);
  select test_tenancy_id into v_test from public.pm_thabo_rent_pilot_grants
   where organisation_id=p_org and actor_id=auth.uid();
  if (v_snapshot->>'tenancyId')::uuid is distinct from v_tenancy or
    (v_tenancy=v_test and lower(btrim(v_snapshot->>'tenant')) is distinct from lower(btrim(v_name))) then
   raise exception 'During this pilot, rental actions are restricted to the designated test tenant.';
  end if;
 end if;
 return public.pm_thabo_finish_rent_internal(p_org,p_id,p_confirm);
end $$;
revoke all on function public.pm_thabo_prepare_rent(uuid,uuid,bigint,bigint),public.pm_thabo_finish_rent(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_prepare_rent(uuid,uuid,bigint,bigint),public.pm_thabo_finish_rent(uuid,uuid,boolean) to authenticated;
commit;
