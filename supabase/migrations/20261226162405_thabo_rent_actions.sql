-- First Thabo action slice. Do not apply to production without independent release approval.
-- Only bounded rent/receipt operations. No payment initiation; no arbitrary SQL.
create table public.pm_thabo_rent_actions (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null references public.pm_workspaces(organisation_id),
 actor_id uuid not null references auth.users(id),
 tenancy_id uuid not null,
 rent_cents bigint not null check(rent_cents between 0 and 99999999999),
 receipt_cents bigint not null check(receipt_cents between 0 and 99999999999),
 check(rent_cents>0 or receipt_cents>0),
 action_date date not null,
 snapshot jsonb not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '10 minutes'),
 cancelled_at timestamptz,
 completed_at timestamptz,
 result jsonb,
 foreign key(tenancy_id,organisation_id) references public.pm_tenancies(id,organisation_id)
);
alter table public.pm_thabo_rent_actions enable row level security;
revoke all on public.pm_thabo_rent_actions from public,anon,authenticated;
create index pm_thabo_rent_actor on public.pm_thabo_rent_actions(organisation_id,actor_id,created_at);

-- Internal helper; checks role/module at both preview and confirmation and locks the
-- tenancy before reading the ledger (the existing pm_ledger_check also locks it).
create function public.pm_thabo_rent_snapshot(p_org uuid,p_tenancy uuid,p_rent bigint,p_receipt bigint,p_date date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_t public.pm_tenancies%rowtype;
 v_tenant text; v_unit text; v_site text;
 v_month date:=date_trunc('month',p_date)::date;
 v_balance bigint; v_count bigint;
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 perform 1 from public.business_memberships where organisation_id=p_org and user_id=auth.uid()
  and role in ('owner','manager','finance') for share;
 if not found then raise exception 'Finance permission required';end if;
 perform 1 from public.pm_workspaces where organisation_id=p_org and 'property'=any(modules) and 'rent'=any(modules) for share;
 if not found then raise exception 'Rental module inactive';end if;
 if p_rent is null or p_receipt is null or p_rent<0 or p_receipt<0 or p_rent>99999999999 or p_receipt>99999999999 or (p_rent=0 and p_receipt=0)
  or p_date is distinct from (now() at time zone 'Africa/Johannesburg')::date then raise exception 'Invalid current-date rent action';end if;
 select * into v_t from public.pm_tenancies where id=p_tenancy and organisation_id=p_org
  and starts_on<=p_date and (ends_on is null or ends_on>=p_date) for update;
 if not found then raise exception 'Active tenancy unavailable';end if;
 select n.name,u.name,s.name into v_tenant,v_unit,v_site from public.pm_tenants n
 join public.pm_units u on u.id=v_t.unit_id and u.organisation_id=p_org and u.archived_at is null
 join public.business_sites s on s.id=u.site_id and s.organisation_id=p_org and s.archived_at is null
 where n.id=v_t.tenant_id and n.organisation_id=p_org for share of n,u,s;
 if not found then raise exception 'Active property or tenant unavailable';end if;
 if p_rent>0 and p_rent<>v_t.rent_cents then raise exception 'Requested rent differs from the agreed lease amount. Use the rent ledger to review or correct it.';end if;
 if p_rent>0 and exists(select 1 from public.pm_ledger where organisation_id=p_org and tenancy_id=p_tenancy and
  (source_key='rent:'||p_tenancy||':'||to_char(v_month,'YYYY-MM') or (kind='rent' and effective_on>=v_month and effective_on<v_month+interval '1 month'))) then
  raise exception 'Rent is already recorded for this month. Review the ledger; record only a receipt if appropriate.';
 end if;
 -- Conservative cross-proposal duplicate check, including manual payments and reversed receipts.
 if p_receipt>0 and exists(select 1 from public.pm_ledger where organisation_id=p_org and tenancy_id=p_tenancy and kind='payment'
   and effective_on=p_date and amount_cents=-p_receipt) then
  raise exception 'A matching receipt is already recorded today. Review the ledger; use the manual form for a genuinely separate receipt.';
 end if;
 select count(*), coalesce(sum(case when l.effective_on<=p_date and coalesce(o.kind,l.kind) not in ('deposit','deposit_refund') then l.amount_cents else 0 end),0)
 into v_count,v_balance from public.pm_ledger l left join public.pm_ledger o
  on o.id=l.reverses_id and o.organisation_id=p_org and o.tenancy_id=p_tenancy
  where l.organisation_id=p_org and l.tenancy_id=p_tenancy;
 return jsonb_build_object('tenant',v_tenant,'unit',v_unit,'property',v_site,'tenancyId',p_tenancy,
  'date',p_date,'month',v_month,'dueOn',v_month+(v_t.due_day-1),'rentCents',p_rent,'receiptCents',p_receipt,
  'balanceBefore',v_balance,'balanceAfter',v_balance+p_rent-p_receipt,'ledgerCount',v_count,
  'leaseRent',v_t.rent_cents,'startsOn',v_t.starts_on,'endsOn',v_t.ends_on);
end $$;
revoke all on function public.pm_thabo_rent_snapshot(uuid,uuid,bigint,bigint,date) from public,anon,authenticated;

create function public.pm_thabo_prepare_rent(p_org uuid,p_tenancy uuid,p_rent bigint,p_receipt bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_snapshot jsonb; v_action public.pm_thabo_rent_actions%rowtype;
 v_date date:=(now() at time zone 'Africa/Johannesburg')::date;
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 -- Avoid unlimited pending proposals from a single actor; no model or external call.
 perform pg_advisory_xact_lock(hashtextextended('thabo-rent:'||p_org||':'||auth.uid(),0));
 v_snapshot:=public.pm_thabo_rent_snapshot(p_org,p_tenancy,p_rent,p_receipt,v_date);
 if (select count(*) from public.pm_thabo_rent_actions where organisation_id=p_org and actor_id=auth.uid() and created_at>now()-interval '1 hour')>=30 then
  raise exception 'Too many recent action previews. Try later or use the ledger.';
 end if;
 insert into public.pm_thabo_rent_actions(organisation_id,actor_id,tenancy_id,rent_cents,receipt_cents,action_date,snapshot)
 values(p_org,auth.uid(),p_tenancy,p_rent,p_receipt,v_date,v_snapshot) returning * into v_action;
 return v_snapshot||jsonb_build_object('id',v_action.id,'expiresAt',v_action.expires_at);
end $$;

create function public.pm_thabo_finish_rent(p_org uuid,p_id uuid,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.pm_thabo_rent_actions%rowtype; v_snapshot jsonb; v_charge uuid; v_receipt uuid; v_result jsonb; v_balance bigint;
begin
 if auth.uid() is null or p_confirm is null then raise exception 'Explicit decision required';end if;
 perform 1 from public.business_memberships where organisation_id=p_org and user_id=auth.uid() and role in ('owner','manager','finance') for share;
 if not found then raise exception 'Finance permission required';end if;
 perform 1 from public.pm_workspaces where organisation_id=p_org and 'property'=any(modules) and 'rent'=any(modules) for share;
 if not found then raise exception 'Rental module inactive';end if;
 select * into a from public.pm_thabo_rent_actions where id=p_id and organisation_id=p_org and actor_id=auth.uid() for update;
 if not found then raise exception 'Action unavailable';end if;
 if a.completed_at is not null then
  if not p_confirm then raise exception 'Action already recorded. Use the rental ledger to review it.';end if;
  return a.result||jsonb_build_object('replayed',true);
 end if;
 if not p_confirm then
  update public.pm_thabo_rent_actions set cancelled_at=coalesce(cancelled_at,now()) where id=a.id;
  return jsonb_build_object('status','cancelled');
 end if;
 if a.cancelled_at is not null or a.expires_at<=now() then raise exception 'Action expired or cancelled. Ask again for a fresh preview.';end if;
 v_snapshot:=public.pm_thabo_rent_snapshot(p_org,a.tenancy_id,a.rent_cents,a.receipt_cents,a.action_date);
 if v_snapshot is distinct from a.snapshot then raise exception 'The tenancy or ledger changed. Ask again and review the new preview.';end if;
 if a.rent_cents>0 then
  insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,due_on,description,source_key,actor_id)
  values(p_org,a.tenancy_id,'rent',a.rent_cents,(v_snapshot->>'month')::date,(v_snapshot->>'dueOn')::date,
   'Monthly rent '||to_char((v_snapshot->>'month')::date,'YYYY-MM'),'rent:'||a.tenancy_id||':'||to_char((v_snapshot->>'month')::date,'YYYY-MM'),auth.uid())
  returning id into v_charge;
  insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail)
  values(p_org,auth.uid(),'thabo_rent_charge',v_charge,'Confirmed Thabo action '||a.id);
 end if;
 if a.receipt_cents>0 then
  -- Reuse the regular ledger RPC for the payment and its existing validation/audit.
  v_receipt:=(public.pm_mutate(p_org,'ledger',jsonb_build_object('kind','payment','amountCents',a.receipt_cents,
    'tenancyId',a.tenancy_id,'date',a.action_date,'description','Rent receipt recorded by Thabo',
    'reference','Thabo action '||a.id,'key','thabo:'||a.id,'confirm',true))->>'id')::uuid;
  if v_receipt is null then raise exception 'Receipt was not saved';end if;
  insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail)
  values(p_org,auth.uid(),'thabo_rent_receipt',v_receipt,'Confirmed Thabo action '||a.id);
 end if;
 -- Confirm actual persisted rows and their values in the same atomic transaction.
 if (a.rent_cents>0 and not exists(select 1 from public.pm_ledger where id=v_charge and organisation_id=p_org and tenancy_id=a.tenancy_id and kind='rent' and amount_cents=a.rent_cents))
 or (a.receipt_cents>0 and not exists(select 1 from public.pm_ledger where id=v_receipt and organisation_id=p_org and tenancy_id=a.tenancy_id and kind='payment' and amount_cents=-a.receipt_cents)) then
  raise exception 'Unable to verify saved ledger entries';
 end if;
 select coalesce(sum(l.amount_cents),0) into v_balance from public.pm_ledger l
 left join public.pm_ledger o on o.id=l.reverses_id and o.organisation_id=p_org and o.tenancy_id=a.tenancy_id
 where l.organisation_id=p_org and l.tenancy_id=a.tenancy_id and l.effective_on<=a.action_date and coalesce(o.kind,l.kind) not in ('deposit','deposit_refund');
 if v_balance is distinct from (v_snapshot->>'balanceAfter')::bigint then raise exception 'Saved balance did not match the confirmed preview';end if;
 v_result:=jsonb_build_object('status','recorded','chargeId',v_charge,'receiptId',v_receipt,
  'tenant',v_snapshot->>'tenant','rentCents',a.rent_cents,'receiptCents',a.receipt_cents,
  'balanceAfter',v_balance,'date',a.action_date,'month',v_snapshot->'month');
 update public.pm_thabo_rent_actions set completed_at=now(),result=v_result where id=a.id;
 return v_result;
end $$;
revoke all on function public.pm_thabo_prepare_rent(uuid,uuid,bigint,bigint),public.pm_thabo_finish_rent(uuid,uuid,boolean) from public,anon;
grant execute on function public.pm_thabo_prepare_rent(uuid,uuid,bigint,bigint),public.pm_thabo_finish_rent(uuid,uuid,boolean) to authenticated;
