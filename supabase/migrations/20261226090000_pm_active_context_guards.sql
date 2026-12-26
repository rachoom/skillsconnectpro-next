-- Disallow new repairs against archived property records and inactive tenancies.
-- Historical request updates are not revalidated unless its context is changed.
create or replace function public.pm_validate_request_context()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.unit_id is null and new.tenancy_id is not null then
    raise exception 'A tenancy must be linked to its rental unit';
  end if;
  if new.unit_id is not null or new.tenancy_id is not null then
    if not exists (
      select 1 from public.business_sites s
      where s.id=new.site_id and s.organisation_id=new.organisation_id and s.archived_at is null
    ) then raise exception 'This property is archived or unavailable'; end if;
    if not exists (
      select 1 from public.pm_units u
      where u.id=new.unit_id and u.organisation_id=new.organisation_id
        and u.site_id=new.site_id and u.archived_at is null
    ) then raise exception 'This rental unit is archived or does not belong to this property'; end if;
  end if;
  if new.tenancy_id is not null and not exists (
    select 1 from public.pm_tenancies t
    where t.id=new.tenancy_id and t.organisation_id=new.organisation_id
      and t.unit_id=new.unit_id
      and t.starts_on <= (now() at time zone 'Africa/Johannesburg')::date
      and (t.ends_on is null or t.ends_on >= (now() at time zone 'Africa/Johannesburg')::date)
  ) then raise exception 'The selected tenancy is not currently active for this unit'; end if;
  return new;
end $$;
revoke all on function public.pm_validate_request_context() from public,anon,authenticated;

-- Prevent new units on retired properties, without rewriting old unit records.
create or replace function public.pm_active_site_for_unit()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if not exists (
    select 1 from public.business_sites s
    where s.id=new.site_id and s.organisation_id=new.organisation_id and s.archived_at is null
  ) then raise exception 'Cannot add or move a rental unit to an archived property'; end if;
  return new;
end $$;
drop trigger if exists pm_active_site_for_unit on public.pm_units;
create trigger pm_active_site_for_unit
before insert or update of site_id on public.pm_units
for each row execute function public.pm_active_site_for_unit();
revoke all on function public.pm_active_site_for_unit() from public,anon,authenticated;
