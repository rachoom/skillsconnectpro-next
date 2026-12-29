-- Explicit rent-period allocations, with receipts recorded on their actual receipt date.
-- Additive to the existing owner-only and 10-minute Thabo pilot.
begin;
alter table public.pm_thabo_rent_actions
 add column allocation_month date,
 add column allocation_rent_entry_id uuid references public.pm_ledger(id),
 add column allocation_available_before bigint,
 add constraint pm_thabo_allocation_month_first check (allocation_month is null or allocation_month=date_trunc('month',allocation_month)::date),
 add constraint pm_thabo_allocation_all_fields check (
  (allocation_month is null and allocation_rent_entry_id is null and allocation_available_before is null)
  or (allocation_month is not null and allocation_rent_entry_id is not null and allocation_available_before>=0 and rent_cents=0 and receipt_cents>0));

create table public.pm_rent_receipt_allocations(
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null references public.pm_workspaces(organisation_id),
 tenancy_id uuid not null,
 action_id uuid not null unique references public.pm_thabo_rent_actions(id),
 receipt_entry_id uuid not null unique references public.pm_ledger(id),
 rent_entry_id uuid not null references public.pm_ledger(id),
 allocated_month date not null check(allocated_month=date_trunc('month',allocated_month)::date),
 amount_cents bigint not null check(amount_cents>0 and amount_cents<=99999999999),
 actor_id uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 reversed_at timestamptz,
 foreign key(tenancy_id,organisation_id) references public.pm_tenancies(id,organisation_id)
);
create index pm_rent_allocations_rent_active on public.pm_rent_receipt_allocations(organisation_id,rent_entry_id) where reversed_at is null;
alter table public.pm_rent_receipt_allocations enable row level security;
revoke all on public.pm_rent_receipt_allocations from public,anon,authenticated,service_role;

-- An allocation is a link between two verified ledger rows, never an
-- additional debit/credit. It must not change account totals.
create function public.pm_thabo_allocation_capacity(p_org uuid,p_tenancy uuid,p_month date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_charge uuid; v_charge_cents bigint; v_count bigint; v_used bigint; v_old_count bigint;
 v_today date:=(now() at time zone 'Africa/Johannesburg')::date;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_month is null or p_month<>date_trunc('month',p_month)::date
  or p_month>date_trunc('month',v_today)::date
  or p_month<date_trunc('month',v_today-interval '24 months')::date then
  raise exception 'Choose one posted rental month within the last 24 months.';end if;
 -- Serialize on the tenancy before checking allocations; other ledger mutations
 -- also lock the same tenancy via pm_check_ledger.
 perform 1 from public.pm_tenancies where organisation_id=p_org and id=p_tenancy for update;
 if not found then raise exception 'Active tenancy unavailable';end if;
 select count(*),max(l.id),max(l.amount_cents) into v_count,v_charge,v_charge_cents
 from public.pm_ledger l where l.organisation_id=p_org and l.tenancy_id=p_tenancy and l.kind='rent'
  and l.effective_on>=p_month and l.effective_on<(p_month+interval '1 month')::date
  and not exists(select 1 from public.pm_ledger v where v.organisation_id=p_org and v.reverses_id=l.id);
 if v_count<>1 then raise exception 'Exactly one active posted rent charge is required for the selected month. Review the rental ledger.';end if;
 perform 1 from public.pm_ledger where id=v_charge and organisation_id=p_org for update;
 select coalesce(sum(amount_cents),0) into v_used from public.pm_rent_receipt_allocations
 where organisation_id=p_org and tenancy_id=p_tenancy and rent_entry_id=v_charge and reversed_at is null;
 if v_used>v_charge_cents then raise exception 'Existing allocations exceed the posted rent. Review the ledger.';end if;
 select count(*) into v_old_count from public.pm_ledger p
 where p.organisation_id=p_org and p.tenancy_id=p_tenancy and p.kind='payment'
  and not exists(select 1 from public.pm_ledger v where v.reverses_id=p.id and v.organisation_id=p_org)
  and not exists(select 1 from public.pm_rent_receipt_allocations a where a.receipt_entry_id=p.id and a.reversed_at is null);
 return jsonb_build_object('rentEntryId',v_charge,'chargeCents',v_charge_cents,
   'alreadyAllocatedCents',v_used,'availableCents',v_charge_cents-v_used,
   'legacyUnallocatedReceipts',v_old_count,'allocationMonth',to_char(p_month,'YYYY-MM'));
end $$;
revoke all on function public.pm_thabo_allocation_capacity(uuid,uuid,date) from public,anon,authenticated,service_role;

create function public.pm_thabo_prepare_allocated_rent(p_org uuid,p_tenancy uuid,p_receipt bigint,p_month date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_preview jsonb; v_capacity jsonb; v_id uuid;
begin
 if p_receipt is null or p_receipt<=0 or p_receipt>99999999999 then
  raise exception 'Enter an exact positive received amount.';end if;
 -- Reuse the existing actor, organisation, grant, role, lease and budget gates.
 v_preview:=public.pm_thabo_prepare_rent(p_org,p_tenancy,0,p_receipt);
 v_capacity:=public.pm_thabo_allocation_capacity(p_org,p_tenancy,p_month);
 if p_receipt>(v_capacity->>'availableCents')::bigint then
  raise exception 'Payment exceeds the remaining explicitly allocatable posted rent. Review existing payments and the rental ledger.';end if;
 v_id:=(v_preview->>'id')::uuid;
 update public.pm_thabo_rent_actions set allocation_month=p_month,
  allocation_rent_entry_id=(v_capacity->>'rentEntryId')::uuid,
  allocation_available_before=(v_capacity->>'availableCents')::bigint
 where id=v_id and organisation_id=p_org and actor_id=auth.uid() and completed_at is null;
 if not found then raise exception 'Action unavailable';end if;
 return v_preview||jsonb_build_object('allocationMonth',to_char(p_month,'YYYY-MM'),
  'allocationChargeCents',(v_capacity->>'chargeCents')::bigint,
  'allocationAvailableBefore',(v_capacity->>'availableCents')::bigint,
  'allocationAvailableAfter',(v_capacity->>'availableCents')::bigint-p_receipt,
  'priorUnallocatedReceipts',(v_capacity->>'legacyUnallocatedReceipts')::bigint);
end $$;
revoke all on function public.pm_thabo_prepare_allocated_rent(uuid,uuid,bigint,date) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_prepare_allocated_rent(uuid,uuid,bigint,date) to authenticated;

-- Existing confirmation endpoint remains unchanged. For explicit allocations,
-- insert the payment AND its link in one transaction; failures roll back both.
create or replace function public.pm_thabo_finish_rent(p_org uuid,p_id uuid,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_name text; a public.pm_thabo_rent_actions%rowtype; v_test uuid;
 v_capacity jsonb; v_result jsonb; v_alloc uuid;
begin
 v_name:=public.pm_thabo_require_rent_pilot(p_org);
 select * into a from public.pm_thabo_rent_actions
 where id=p_id and organisation_id=p_org and actor_id=auth.uid() for update;
 if not found then raise exception 'Action unavailable';end if;
 if p_confirm is true then
  perform public.pm_thabo_check_ledger_target(p_org,a.tenancy_id,v_name);
  select test_tenancy_id into v_test from public.pm_thabo_rent_pilot_grants
   where organisation_id=p_org and actor_id=auth.uid();
  if (a.snapshot->>'tenancyId')::uuid is distinct from a.tenancy_id or
    (a.tenancy_id=v_test and lower(btrim(a.snapshot->>'tenant')) is distinct from lower(btrim(v_name))) then
   raise exception 'During this pilot, rental actions are restricted to the designated test tenant.';
  end if;
 end if;
 if a.allocation_month is null or p_confirm is false then
  return public.pm_thabo_finish_rent_internal(p_org,p_id,p_confirm);
 end if;
 if a.completed_at is not null then
  if not exists(select 1 from public.pm_rent_receipt_allocations
   where action_id=p_id and organisation_id=p_org) then
   raise exception 'Previously recorded allocation could not be verified';end if;
  return a.result||jsonb_build_object('replayed',true);
 end if;
 if a.cancelled_at is not null or a.expires_at<=now() then raise exception 'Action expired or cancelled. Ask again for a fresh preview.';end if;
 if a.rent_cents<>0 or a.receipt_cents<=0 then raise exception 'Invalid allocation preview';end if;
 v_capacity:=public.pm_thabo_allocation_capacity(p_org,a.tenancy_id,a.allocation_month);
 if (v_capacity->>'rentEntryId')::uuid is distinct from a.allocation_rent_entry_id
  or (v_capacity->>'availableCents')::bigint is distinct from a.allocation_available_before
  or a.receipt_cents>(v_capacity->>'availableCents')::bigint then
   raise exception 'The posted rent or allocation changed. Ask again for a fresh preview.';end if;
 v_result:=public.pm_thabo_finish_rent_internal(p_org,p_id,true);
 if v_result->>'status'<>'recorded' or (v_result->>'receiptId')::uuid is null then
  raise exception 'Unable to verify saved receipt';end if;
 insert into public.pm_rent_receipt_allocations
  (organisation_id,tenancy_id,action_id,receipt_entry_id,rent_entry_id,allocated_month,amount_cents,actor_id)
 values(p_org,a.tenancy_id,a.id,(v_result->>'receiptId')::uuid,
  a.allocation_rent_entry_id,a.allocation_month,a.receipt_cents,auth.uid())
 returning id into v_alloc;
 if not exists(select 1 from public.pm_ledger p join public.pm_ledger r on r.id=a.allocation_rent_entry_id
   where p.id=(v_result->>'receiptId')::uuid and p.organisation_id=p_org and r.organisation_id=p_org
    and p.tenancy_id=a.tenancy_id and r.tenancy_id=a.tenancy_id and p.kind='payment' and r.kind='rent'
    and p.amount_cents=-a.receipt_cents and r.effective_on>=a.allocation_month
    and r.effective_on<(a.allocation_month+interval '1 month')::date) then
  raise exception 'Saved allocation does not match ledger entries';end if;
 insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail)
 values(p_org,auth.uid(),'thabo_rent_allocate',v_alloc,
 'Receipt linked to rent period '||to_char(a.allocation_month,'YYYY-MM')||' by Thabo action '||a.id);
 v_result:=v_result||jsonb_build_object('allocationMonth',to_char(a.allocation_month,'YYYY-MM'),
  'allocationId',v_alloc,'allocationAvailableAfter',
  (v_capacity->>'availableCents')::bigint-a.receipt_cents);
 update public.pm_thabo_rent_actions set result=v_result where id=a.id;
 return v_result;
end $$;
revoke all on function public.pm_thabo_finish_rent(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_finish_rent(uuid,uuid,boolean) to authenticated;

-- Reversing a recorded receipt makes its explicit period allocation inactive.
create function public.pm_thabo_void_reversed_allocation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if NEW.kind='reversal' then
  update public.pm_rent_receipt_allocations a set reversed_at=now()
   where a.organisation_id=NEW.organisation_id and a.receipt_entry_id=NEW.reverses_id
    and a.reversed_at is null;
 end if;
 return NEW;
end $$;
revoke all on function public.pm_thabo_void_reversed_allocation() from public,anon,authenticated,service_role;
create trigger pm_thabo_allocation_on_reversal after insert on public.pm_ledger
 for each row when (NEW.kind='reversal') execute function public.pm_thabo_void_reversed_allocation();
commit;
