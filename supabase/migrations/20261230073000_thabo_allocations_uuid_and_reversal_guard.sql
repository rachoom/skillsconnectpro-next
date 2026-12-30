-- Correct UUID aggregate, and revoke allocations if rent charge or receipt is reversed.
begin;
create or replace function public.pm_thabo_allocation_capacity(p_org uuid,p_tenancy uuid,p_month date)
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
 select count(*),min(l.id::text)::uuid,max(l.amount_cents) into v_count,v_charge,v_charge_cents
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
create or replace function public.pm_thabo_void_reversed_allocation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if NEW.kind='reversal' then
  update public.pm_rent_receipt_allocations a set reversed_at=now()
   where a.organisation_id=NEW.organisation_id and (a.receipt_entry_id=NEW.reverses_id or a.rent_entry_id=NEW.reverses_id)
    and a.reversed_at is null;
 end if;
 return NEW;
end $$;
commit;
