-- Staging only. Every synthetic row is rolled back. No DELETE, no external payment.
-- Runs against the already migrated owner-only Thabo V4 schema.
begin;
do $test$
declare v_org uuid; v_owner uuid; v_site uuid; v_unit uuid; v_tenant uuid;
 v_tenancy uuid; v_charge uuid; v_preview jsonb; v_recorded jsonb; v_replay jsonb;
 v_second jsonb; v_receipt uuid; v_denied boolean; v_count int;
begin
 select m.organisation_id,m.user_id into strict v_org,v_owner
 from public.business_memberships m join public.pm_workspaces w
  on w.organisation_id=m.organisation_id where m.role='owner' limit 1;
 perform set_config('request.jwt.claim.sub',v_owner::text,true);
 perform set_config('request.jwt.claim.role','authenticated',true);
 insert into public.business_sites(organisation_id,name)
 values(v_org,'Synthetic V4 November property') returning id into v_site;
 insert into public.pm_units(organisation_id,site_id,name)
 values(v_org,v_site,'V4 Audit Unit') returning id into v_unit;
 insert into public.pm_tenants(organisation_id,name,status)
 values(v_org,'Thabo V4 Synthetic Tenant','active') returning id into v_tenant;
 insert into public.pm_tenancies(organisation_id,unit_id,tenant_id,starts_on,rent_cents,due_day)
 values(v_org,v_unit,v_tenant,'2026-10-01',50000,7) returning id into v_tenancy;
 insert into public.pm_thabo_rent_pilot_grants
  (organisation_id,actor_id,test_tenant_name,expires_at,enabled,test_tenancy_id,owner_ledger_enabled)
 values(v_org,v_owner,'Thabo V4 Synthetic Tenant',now()+interval '30 minutes',true,v_tenancy,false);
 -- A November contractual liability; today's receipt must stay dated today.
 insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,due_on,description,source_key,actor_id)
 values(v_org,v_tenancy,'rent',50000,'2026-11-01','2026-11-07','QA November rent liability',
  'qa-v4-rent-'||gen_random_uuid()::text,v_owner) returning id into v_charge;
 v_preview:=public.pm_thabo_prepare_allocated_rent(v_org,v_tenancy,20000,'2026-11-01');
 if v_preview->>'allocationMonth'<>'2026-11' or
  (v_preview->>'allocationAvailableBefore')::bigint<>50000 or
  (v_preview->>'allocationAvailableAfter')::bigint<>30000 then
  raise exception 'V4 preview failed %',v_preview;
 end if;
 v_recorded:=public.pm_thabo_finish_rent(v_org,(v_preview->>'id')::uuid,true);
 if v_recorded->>'status'<>'recorded' or v_recorded->>'allocationMonth'<>'2026-11'
  or (v_recorded->>'balanceAfter')::bigint<>30000 then raise exception 'V4 posted result wrong %',v_recorded;end if;
 v_receipt:=(v_recorded->>'receiptId')::uuid;
 if not exists(select 1 from public.pm_ledger where id=v_receipt and tenancy_id=v_tenancy
  and effective_on=(now() at time zone 'Africa/Johannesburg')::date and amount_cents=-20000) then
  raise exception 'Receipt date is not today or amount is not R200';
 end if;
 if not exists(select 1 from public.pm_rent_receipt_allocations
  where receipt_entry_id=v_receipt and rent_entry_id=v_charge and allocated_month='2026-11-01'
   and amount_cents=20000 and reversed_at is null) then
  raise exception 'Receipt was not allocated to November';
 end if;
 v_replay:=public.pm_thabo_finish_rent(v_org,(v_preview->>'id')::uuid,true);
 if v_replay->>'replayed'<>'true' then raise exception 'Replay was not idempotent';end if;
 select count(*) into v_count from public.pm_ledger where tenancy_id=v_tenancy;
 if v_count<>2 then raise exception 'Replay duplicated a receipt';end if;
 -- A second partial payment must be allowed with R300 still explicitly unallocated.
 v_second:=public.pm_thabo_prepare_allocated_rent(v_org,v_tenancy,15000,'2026-11-01');
 if (v_second->>'allocationAvailableBefore')::bigint<>30000 then raise exception 'Second available amount incorrect';end if;
 -- Prevent existing concurrent/stale proposal from being posted after the balance changes.
 v_denied:=false;
 begin
  perform public.pm_thabo_prepare_allocated_rent(v_org,v_tenancy,40000,'2026-11-01');
 exception when others then v_denied:=true;end;
 if not v_denied then raise exception 'Over-allocation preview accepted';end if;
 v_denied:=false;
 begin
  perform public.pm_thabo_prepare_allocated_rent(v_org,v_tenancy,10000,'2027-01-01');
 exception when others then v_denied:=true;end;
 if not v_denied then raise exception 'Future allocation preview accepted';end if;
 v_denied:=false;
 begin
  perform public.pm_thabo_prepare_allocated_rent(v_org,v_tenancy,10000,'2026-10-01');
 exception when others then v_denied:=true;end;
 if not v_denied then raise exception 'Missing posted October charge was accepted';end if;
 -- The receipt's ledger reversal voids the allocation but preserves its history.
 insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,description,
  source_key,reverses_id,actor_id)
 values(v_org,v_tenancy,'reversal',20000,(now() at time zone 'Africa/Johannesburg')::date,
  'QA reversal of Thabo receipt','qa-v4-reverse-'||gen_random_uuid()::text,v_receipt,v_owner);
 if not exists(select 1 from public.pm_rent_receipt_allocations where receipt_entry_id=v_receipt
   and reversed_at is not null) then raise exception 'Receipt reversal retained active allocation';end if;
 -- The previously prepared second snapshot is now stale.
 v_denied:=false;
 begin
  perform public.pm_thabo_finish_rent(v_org,(v_second->>'id')::uuid,true);
 exception when others then v_denied:=true;end;
 if not v_denied then raise exception 'Stale allocation preview posted';end if;
 -- Permissions: a different signed-in actor with no owner pilot cannot prepare.
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 v_denied:=false;
 begin
  perform public.pm_thabo_prepare_allocated_rent(v_org,v_tenancy,5000,'2026-11-01');
 exception when others then v_denied:=true;end;
 if not v_denied then raise exception 'Unauthorised actor prepared allocated rent';end if;
end $test$;
select 'PASS: November allocation on today receipt; preview/confirm; exact cents; replay; over-allocation; stale proposal; reversal; role gate (all rolled back)' as result;
rollback;