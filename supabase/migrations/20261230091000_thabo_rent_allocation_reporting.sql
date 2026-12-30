-- Read-only, per-tenancy allocation audit for authorised finance users.
-- Tenant statements remain accessible without exposing allocations to other organisations.
begin;
create function public.pm_thabo_allocations_for_tenancy(p_org uuid,p_tenancy uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 perform 1 from public.business_memberships m
 join public.pm_workspaces w on w.organisation_id=m.organisation_id
 where m.organisation_id=p_org and m.user_id=auth.uid()
  and m.role in ('owner','manager','finance') and 'rent'=any(w.modules);
 if not found then raise exception 'Finance permission required';end if;
 perform 1 from public.pm_tenancies where organisation_id=p_org and id=p_tenancy;
 if not found then raise exception 'Tenancy unavailable';end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'receiptId',a.receipt_entry_id,
  'rentEntryId',a.rent_entry_id,
  'month',to_char(a.allocated_month,'YYYY-MM'),
  'amountCents',a.amount_cents,
  'reversed',a.reversed_at is not null
 ) order by a.created_at,a.id),'[]'::jsonb) into v_rows
 from public.pm_rent_receipt_allocations a
 where a.organisation_id=p_org and a.tenancy_id=p_tenancy;
 return v_rows;
end $$;
revoke all on function public.pm_thabo_allocations_for_tenancy(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_allocations_for_tenancy(uuid,uuid) to authenticated;
commit;