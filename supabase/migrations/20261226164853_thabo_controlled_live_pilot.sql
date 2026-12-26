-- Controlled rollout: default-deny, account + organisation + fictional tenant scope.
-- No data or grants to real users are seeded by this migration.
create table public.pm_thabo_rent_pilot_grants (
 organisation_id uuid not null references public.pm_workspaces(organisation_id),
 actor_id uuid not null,
 test_tenant_name text not null check(length(btrim(test_tenant_name)) between 1 and 140),
 expires_at timestamptz not null,
 enabled boolean not null default false,
 created_at timestamptz not null default now(),
 primary key(organisation_id,actor_id),
 foreign key(organisation_id,actor_id) references public.business_memberships(organisation_id,user_id) on delete cascade
);
alter table public.pm_thabo_rent_pilot_grants enable row level security;
revoke all on public.pm_thabo_rent_pilot_grants from public,anon,authenticated,service_role;

-- Keep the previously validated transaction code private. Only the gated wrappers
-- below are exposed to signed-in users. Renaming preserves its exact implementation.
alter function public.pm_thabo_prepare_rent(uuid,uuid,bigint,bigint) rename to pm_thabo_prepare_rent_internal;
alter function public.pm_thabo_finish_rent(uuid,uuid,boolean) rename to pm_thabo_finish_rent_internal;
revoke all on function public.pm_thabo_prepare_rent_internal(uuid,uuid,bigint,bigint),public.pm_thabo_finish_rent_internal(uuid,uuid,boolean),
 public.pm_thabo_rent_snapshot(uuid,uuid,bigint,bigint,date) from public,anon,authenticated,service_role;

-- Read-only feature status; never reveals another account's grant.
create function public.pm_thabo_rent_pilot_enabled(p_org uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
  select 1 from public.pm_thabo_rent_pilot_grants g
  join public.business_memberships m on m.organisation_id=g.organisation_id and m.user_id=g.actor_id
  join public.pm_workspaces w on w.organisation_id=g.organisation_id
  where g.organisation_id=p_org and g.actor_id=auth.uid() and g.enabled and g.expires_at>now()
   and m.role in ('owner','manager','finance') and 'property'=any(w.modules) and 'rent'=any(w.modules)
 )
$$;

-- Lock the grant throughout a transaction so revocation and confirmation serialize.
create function public.pm_thabo_require_rent_pilot(p_org uuid)
returns text language plpgsql security definer set search_path='' as $$
declare v_name text;
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if not exists(select 1 from public.business_memberships where organisation_id=p_org
  and user_id=auth.uid() and role in ('owner','manager','finance')) then raise exception 'Finance permission required';end if;
 select test_tenant_name into v_name from public.pm_thabo_rent_pilot_grants
 where organisation_id=p_org and actor_id=auth.uid() and enabled and expires_at>now() for share;
 if not found then raise exception 'Thabo rental pilot access is not enabled for this account.';end if;
 return v_name;
end $$;

create function public.pm_thabo_check_test_tenant(p_org uuid,p_tenancy uuid,p_name text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.pm_tenancies t join public.pm_tenants n
 on n.id=t.tenant_id and n.organisation_id=t.organisation_id
 where t.id=p_tenancy and t.organisation_id=p_org and lower(btrim(n.name))=lower(btrim(p_name))) then
  raise exception 'During this pilot, rental actions are restricted to the designated test tenant.';
 end if;
end $$;

create function public.pm_thabo_prepare_rent(p_org uuid,p_tenancy uuid,p_rent bigint,p_receipt bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_name text; v_preview jsonb;
begin
 v_name:=public.pm_thabo_require_rent_pilot(p_org);
 perform public.pm_thabo_check_test_tenant(p_org,p_tenancy,v_name);
 v_preview:=public.pm_thabo_prepare_rent_internal(p_org,p_tenancy,p_rent,p_receipt);
 -- The transaction's locked snapshot must still match the permitted name.
 if lower(btrim(v_preview->>'tenant')) is distinct from lower(btrim(v_name)) then
  raise exception 'During this pilot, rental actions are restricted to the designated test tenant.';
 end if;
 return v_preview;
end $$;

create function public.pm_thabo_finish_rent(p_org uuid,p_id uuid,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_name text; v_tenancy uuid; v_snapshot jsonb;
begin
 v_name:=public.pm_thabo_require_rent_pilot(p_org);
 select tenancy_id,snapshot into v_tenancy,v_snapshot from public.pm_thabo_rent_actions
 where id=p_id and organisation_id=p_org and actor_id=auth.uid() for update;
 if not found then raise exception 'Action unavailable';end if;
 if p_confirm is true then
  perform public.pm_thabo_check_test_tenant(p_org,v_tenancy,v_name);
  if lower(btrim(v_snapshot->>'tenant')) is distinct from lower(btrim(v_name)) then
   raise exception 'During this pilot, rental actions are restricted to the designated test tenant.';
  end if;
 end if;
 return public.pm_thabo_finish_rent_internal(p_org,p_id,p_confirm);
end $$;

revoke all on function public.pm_thabo_require_rent_pilot(uuid),public.pm_thabo_check_test_tenant(uuid,uuid,text)
 from public,anon,authenticated,service_role;
revoke all on function public.pm_thabo_rent_pilot_enabled(uuid),public.pm_thabo_prepare_rent(uuid,uuid,bigint,bigint),
 public.pm_thabo_finish_rent(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_rent_pilot_enabled(uuid),public.pm_thabo_prepare_rent(uuid,uuid,bigint,bigint),
 public.pm_thabo_finish_rent(uuid,uuid,boolean) to authenticated;
