-- No automatic grants. A privileged operator must pin the existing approved
-- synthetic tenancy before allowing previews or confirmations after rollout.
begin;
alter table public.pm_thabo_rent_pilot_grants
 add column test_tenancy_id uuid references public.pm_tenancies(id) on delete set null;

create or replace function public.pm_thabo_check_test_tenant(p_org uuid,p_tenancy uuid,p_name text)
returns void language plpgsql security definer set search_path='' as $$
begin
 -- Both prepare and confirm already lock the grant via pm_thabo_require_rent_pilot.
 -- Recheck the ID and recorded name, even when the caller uses the RPC directly.
 if not exists(
  select 1 from public.pm_thabo_rent_pilot_grants g
  join public.pm_tenancies t on t.id=g.test_tenancy_id and t.organisation_id=g.organisation_id
  join public.pm_tenants n on n.id=t.tenant_id and n.organisation_id=t.organisation_id
  where g.actor_id=auth.uid() and g.organisation_id=p_org and g.enabled and g.expires_at>now()
   and g.test_tenant_name=p_name and t.id=p_tenancy
   and lower(btrim(n.name))=lower(btrim(p_name))
 ) then
  raise exception 'During this pilot, rental actions are restricted to the designated test tenant.';
 end if;
end $$;
revoke all on function public.pm_thabo_check_test_tenant(uuid,uuid,text)
 from public,anon,authenticated,service_role;
commit;
