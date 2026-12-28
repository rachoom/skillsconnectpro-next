-- No live subscriptions are activated by this migration.
-- Service-role provisioning requires a separately verified commercial contract.
-- Sandbox PayFast records are never a source of premium production access.
begin;
create table public.pm_ai_quality_entitlements (
  organisation_id uuid primary key references public.business_organisations(id) on delete cascade,
  plan_code text not null check (plan_code in ('property_essential','property_gold','property_executive')),
  status text not null check (status in ('active','trial','past_due','paused','cancelled','expired')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  verified_reference text not null check (length(trim(verified_reference)) between 1 and 200)
);
alter table public.pm_ai_quality_entitlements enable row level security;
revoke all on public.pm_ai_quality_entitlements from public, anon, authenticated;
grant select, insert, update on public.pm_ai_quality_entitlements to service_role;

create function public.pm_thabo_ai_plan(p_org uuid)
returns text language sql stable security definer set search_path = '' as $$
  select e.plan_code
  from public.pm_ai_quality_entitlements e
  where e.organisation_id = p_org
    and auth.uid() is not null
    and public.business_role(p_org) in ('owner','manager','finance','viewer')
    and e.status in ('active','trial')
    and e.starts_at <= now() and e.ends_at > now()
$$;
revoke all on function public.pm_thabo_ai_plan(uuid) from public, anon;
grant execute on function public.pm_thabo_ai_plan(uuid) to authenticated;
commit;
