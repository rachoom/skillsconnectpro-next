-- Default-deny extension. No grants activated and no customer records seeded.
begin;
alter table public.pm_thabo_rent_pilot_grants
 add column financial_test_enabled boolean not null default false,
 add column financial_real_enabled boolean not null default false;

-- Distinguish an internal deposit offset from an actual cash refund. Its paired
-- credit is non-cash rental relief. Both halves must be inserted atomically.
alter table public.pm_ledger drop constraint pm_ledger_kind_check,
 drop constraint pm_ledger_check;
alter table public.pm_ledger add constraint pm_ledger_kind_check
 check(kind in ('rent','utility','charge','payment','credit','deposit','deposit_refund','deposit_allocation','reversal')),
 add constraint pm_ledger_check check((kind in ('payment','credit','deposit_refund','deposit_allocation') and amount_cents<0)
  or kind='reversal' or (kind in ('rent','utility','charge','deposit') and amount_cents>0));

create or replace function public.pm_check_ledger() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_sum bigint; v_kind text; v_original record;
begin
 perform 1 from public.pm_tenancies where id=new.tenancy_id and organisation_id=new.organisation_id for update;
 if new.kind='reversal' then
  select kind,source_key into v_original from public.pm_ledger where id=new.reverses_id and organisation_id=new.organisation_id and tenancy_id=new.tenancy_id;
  if not found then raise exception 'Reversal original unavailable';end if;
  if v_original.kind='deposit_allocation' or v_original.source_key like 'thabo-allocation:%' then
   raise exception 'Deposit allocations require a paired correction; do not reverse one side';
  end if;
  v_kind:=v_original.kind;
 else v_kind:=new.kind;end if;
 if v_kind in ('deposit','deposit_refund','deposit_allocation') then
  select coalesce(sum(l.amount_cents),0) into v_sum from public.pm_ledger l left join public.pm_ledger original on original.id=l.reverses_id
   where l.organisation_id=new.organisation_id and l.tenancy_id=new.tenancy_id and coalesce(original.kind,l.kind) in ('deposit','deposit_refund','deposit_allocation');
  if v_sum+new.amount_cents<0 then raise exception 'Deposit refund or correction exceeds the recorded deposit held';end if;
 end if;
 return new;
end $$;
revoke all on function public.pm_check_ledger() from public,anon,authenticated,service_role;

create table public.pm_thabo_financial_actions (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null references public.pm_workspaces(organisation_id),
 actor_id uuid not null references auth.users(id),
 tenancy_id uuid not null,
 action text not null check(action in ('deposit_receipt','deposit_refund','deposit_allocation','rent_credit','payment_reversal')),
 amount_cents bigint, reason text, action_date date not null, snapshot jsonb not null,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '10 minutes',
 cancelled_at timestamptz, completed_at timestamptz, result jsonb,
 foreign key(tenancy_id,organisation_id) references public.pm_tenancies(id,organisation_id),
 check((completed_at is null)=(result is null)),check(cancelled_at is null or completed_at is null)
);
alter table public.pm_thabo_financial_actions enable row level security;
revoke all on public.pm_thabo_financial_actions from public,anon,authenticated,service_role;
create index pm_thabo_financial_actor on public.pm_thabo_financial_actions(organisation_id,actor_id,created_at);

create function public.pm_thabo_financial_scope(p_org uuid,p_tenancy uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare v_grant public.pm_thabo_rent_pilot_grants%rowtype; v_role text; v_name text;
begin
 v_name:=public.pm_thabo_require_rent_pilot(p_org);
 select role into v_role from public.business_memberships where organisation_id=p_org and user_id=auth.uid() and role in ('owner','manager','finance') for share;
 if not found then raise exception 'Finance permission required';end if;
 perform 1 from public.pm_workspaces where organisation_id=p_org and 'property'=any(modules) and 'rent'=any(modules) for share;
 if not found then raise exception 'Rental module inactive';end if;
 select * into v_grant from public.pm_thabo_rent_pilot_grants where organisation_id=p_org and actor_id=auth.uid() and enabled and expires_at>now() for share;
 if not found or v_grant.test_tenancy_id is null then raise exception 'Financial action pilot is not enabled';end if;
 if p_tenancy=v_grant.test_tenancy_id and v_grant.financial_test_enabled then
  perform public.pm_thabo_check_test_tenant(p_org,p_tenancy,v_name);return true;
 end if;
 if p_tenancy<>v_grant.test_tenancy_id and v_role='owner' and v_grant.owner_ledger_enabled and v_grant.financial_real_enabled then
  return false;
 end if;
 raise exception 'Financial action pilot is not enabled for this tenancy';
end $$;

create function public.pm_thabo_financial_snapshot(p_org uuid,p_tenancy uuid,p_action text,p_amount bigint,p_reason text,p_date date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_test boolean; v_lease public.pm_tenancies%rowtype; v_tenant text;v_unit text;v_site text;v_balance bigint;v_deposit bigint;v_hash text;
 v_amount bigint:=p_amount; v_original public.pm_ledger%rowtype;
 v_db bigint:=0;v_rb bigint:=0;v_kind text;
begin
 v_test:=public.pm_thabo_financial_scope(p_org,p_tenancy);
 if p_action is null or p_action not in ('deposit_receipt','deposit_refund','deposit_allocation','rent_credit','payment_reversal') or p_date is distinct from (now() at time zone 'Africa/Johannesburg')::date then raise exception 'Invalid financial action or date';end if;
 select * into v_lease from public.pm_tenancies where id=p_tenancy and organisation_id=p_org and starts_on<=p_date and (ends_on is null or ends_on>=p_date) for update;
 if not found then raise exception 'Active tenancy unavailable';end if;
 select n.name,u.name,s.name into v_tenant,v_unit,v_site from public.pm_tenants n
 join public.pm_units u on u.id=v_lease.unit_id and u.organisation_id=p_org and u.archived_at is null
 join public.business_sites s on s.id=u.site_id and s.organisation_id=p_org and s.archived_at is null
 where n.id=v_lease.tenant_id and n.organisation_id=p_org for share of n,u,s;
 if not found then raise exception 'Active property or tenant unavailable';end if;
 -- All inserts (including manual forms) lock the same tenancy via pm_ledger_check.
 -- Bind the review to the exact ledger contents, not only the aggregate balance.
 select coalesce(sum(l.amount_cents) filter(where l.effective_on<=p_date and coalesce(o.kind,l.kind) not in ('deposit','deposit_refund','deposit_allocation')),0),
 coalesce(sum(l.amount_cents) filter(where l.effective_on<=p_date and coalesce(o.kind,l.kind) in ('deposit','deposit_refund','deposit_allocation')),0),
 md5(coalesce(jsonb_agg(to_jsonb(l) order by l.id)::text,'[]'))
 into v_balance,v_deposit,v_hash from public.pm_ledger l left join public.pm_ledger o on o.id=l.reverses_id and o.organisation_id=p_org and o.tenancy_id=p_tenancy
 where l.organisation_id=p_org and l.tenancy_id=p_tenancy;
 if p_action='payment_reversal' then
  if p_amount is not null or length(btrim(coalesce(p_reason,''))) not between 5 and 140 then raise exception 'Give a correction reason';end if;
  -- Never skip an already reversed latest payment and silently reverse an older one.
  select * into v_original from public.pm_ledger where organisation_id=p_org and tenancy_id=p_tenancy and kind='payment' and effective_on<=p_date order by effective_on desc,created_at desc,id limit 1;
  if v_original.id is null or exists(select 1 from public.pm_ledger where organisation_id=p_org and reverses_id=v_original.id)
   or (select count(*) from public.pm_ledger where organisation_id=p_org and tenancy_id=p_tenancy and kind='payment' and effective_on=v_original.effective_on and created_at=v_original.created_at)<>1 then raise exception 'Latest payment is unavailable, ambiguous or already reversed';end if;
  v_amount:=-v_original.amount_cents;
  v_rb:=v_amount;
 else
  if p_reason is not null then raise exception 'Unexpected correction reason';end if;
  if p_action='deposit_receipt' then v_db:=v_amount;v_kind:='deposit';
  elsif p_action='deposit_refund' then v_db:=-v_amount;v_kind:='deposit_refund';
  elsif p_action='deposit_allocation' then v_db:=-v_amount;v_rb:=-v_amount;v_kind:='deposit_allocation';
  elsif p_action='rent_credit' then v_rb:=-v_amount;v_kind:='credit';end if;
  if exists(select 1 from public.pm_ledger where organisation_id=p_org and tenancy_id=p_tenancy and kind=v_kind and effective_on=p_date and amount_cents=case when v_kind='deposit' then v_amount else -v_amount end)
   then raise exception 'Matching financial record already exists today; review the ledger';end if;
 end if;
 if v_amount is null or v_amount not between 1 and 10000000 then raise exception 'Financial amount outside allowed range';end if;
 if v_deposit<0 or v_deposit+v_db<0 then raise exception 'Deposit held is insufficient';end if;
 if p_action in ('deposit_allocation','rent_credit') and v_balance<v_amount then raise exception 'Credit or allocation exceeds the outstanding rental balance';end if;
 return jsonb_build_object('action',p_action,'tenancyId',p_tenancy,'tenant',v_tenant,'unit',v_unit,'property',v_site,
  'testOnly',v_test,'date',p_date,'amountCents',v_amount,'reason',p_reason,'originalId',v_original.id,'originalDate',v_original.effective_on,'originalDescription',v_original.description,
  'depositBefore',v_deposit,'depositAfter',v_deposit+v_db,'balanceBefore',v_balance,'balanceAfter',v_balance+v_rb,'ledgerHash',v_hash,
  'unitId',v_lease.unit_id,'tenantId',v_lease.tenant_id,'startsOn',v_lease.starts_on,'endsOn',v_lease.ends_on);
end $$;
revoke all on function public.pm_thabo_financial_scope(uuid,uuid),public.pm_thabo_financial_snapshot(uuid,uuid,text,bigint,text,date) from public,anon,authenticated,service_role;

create function public.pm_thabo_prepare_financial(p_org uuid,p_tenancy uuid,p_action text,p_amount bigint,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.pm_thabo_financial_actions%rowtype;v_date date:=(now() at time zone 'Africa/Johannesburg')::date;v_snapshot jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 perform pg_advisory_xact_lock(hashtextextended('thabo-financial:'||p_org||':'||auth.uid(),0));
 v_snapshot:=public.pm_thabo_financial_snapshot(p_org,p_tenancy,p_action,p_amount,p_reason,v_date);
 if (select count(*) from public.pm_thabo_financial_actions where organisation_id=p_org and actor_id=auth.uid() and created_at>now()-interval '1 hour')>=30 then raise exception 'Too many recent financial previews';end if;
 insert into public.pm_thabo_financial_actions(organisation_id,actor_id,tenancy_id,action,amount_cents,reason,action_date,snapshot)
 values(p_org,auth.uid(),p_tenancy,p_action,p_amount,p_reason,v_date,v_snapshot) returning * into v;
 return (v.snapshot-'ledgerHash')||jsonb_build_object('id',v.id,'expiresAt',v.expires_at);
end $$;

create function public.pm_thabo_finish_financial(p_org uuid,p_id uuid,p_confirm boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.pm_thabo_financial_actions%rowtype;v_snapshot jsonb;v_amount bigint;v_entry uuid;v_second uuid;v_kind text;v_delta bigint;v_desc text;
 v_balance bigint;v_deposit bigint;v_result jsonb;v_original uuid;
begin
 if auth.uid() is null or p_confirm is null then raise exception 'Explicit decision required';end if;
 select * into v from public.pm_thabo_financial_actions where id=p_id and organisation_id=p_org and actor_id=auth.uid() for update;
 if not found then raise exception 'Financial action unavailable';end if;
 perform public.pm_thabo_financial_scope(p_org,v.tenancy_id);
 if v.completed_at is not null then
  if not p_confirm then raise exception 'Financial action already recorded';end if;
  return v.result||jsonb_build_object('replayed',true);
 end if;
 if not p_confirm then
  update public.pm_thabo_financial_actions set cancelled_at=coalesce(cancelled_at,now()) where id=v.id;
  return jsonb_build_object('status','cancelled');
 end if;
 if v.cancelled_at is not null or v.expires_at<=now() then raise exception 'Financial preview expired or cancelled';end if;
 v_snapshot:=public.pm_thabo_financial_snapshot(p_org,v.tenancy_id,v.action,v.amount_cents,v.reason,v.action_date);
 if v_snapshot is distinct from v.snapshot then raise exception 'Tenancy or ledger changed; prepare a fresh financial preview';end if;
 v_amount:=(v_snapshot->>'amountCents')::bigint;
 case v.action
 when 'deposit_receipt' then v_kind:='deposit';v_delta:=v_amount;v_desc:='Deposit receipt recorded by Thabo';
 when 'deposit_refund' then v_kind:='deposit_refund';v_delta:=-v_amount;v_desc:='Previously paid deposit refund recorded by Thabo';
 when 'deposit_allocation' then v_kind:='deposit_allocation';v_delta:=-v_amount;v_desc:='Internal deposit allocation to rental account (no cash refund)';
 when 'rent_credit' then v_kind:='credit';v_delta:=-v_amount;v_desc:='Non-cash rental credit recorded by Thabo';
 when 'payment_reversal' then v_kind:='reversal';v_delta:=v_amount;v_desc:='Payment reversal: '||v.reason;v_original:=(v_snapshot->>'originalId')::uuid;
 end case;
 insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,description,reference,source_key,reverses_id,actor_id)
 values(p_org,v.tenancy_id,v_kind,v_delta,v.action_date,v_desc,'Thabo financial action '||v.id,
  case when v.action='payment_reversal' then 'reversal:'||v_original when v.action='deposit_allocation' then 'thabo-allocation:'||v.id||':deposit' else 'thabo-financial:'||v.id end,v_original,auth.uid()) returning id into v_entry;
 if v.action='deposit_allocation' then
  insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,description,reference,source_key,actor_id)
  values(p_org,v.tenancy_id,'credit',-v_amount,v.action_date,'Internal deposit allocation credit (no cash receipt)','Thabo financial action '||v.id,'thabo-allocation:'||v.id||':credit',auth.uid()) returning id into v_second;
 end if;
 select coalesce(sum(l.amount_cents) filter(where coalesce(o.kind,l.kind) not in ('deposit','deposit_refund','deposit_allocation')),0),
 coalesce(sum(l.amount_cents) filter(where coalesce(o.kind,l.kind) in ('deposit','deposit_refund','deposit_allocation')),0)
 into v_balance,v_deposit from public.pm_ledger l left join public.pm_ledger o on o.id=l.reverses_id and o.organisation_id=p_org and o.tenancy_id=v.tenancy_id
 where l.organisation_id=p_org and l.tenancy_id=v.tenancy_id and l.effective_on<=v.action_date;
 if v_balance<>(v_snapshot->>'balanceAfter')::bigint or v_deposit<>(v_snapshot->>'depositAfter')::bigint or not exists(select 1 from public.pm_ledger where id=v_entry and organisation_id=p_org and tenancy_id=v.tenancy_id and kind=v_kind and amount_cents=v_delta)
 or (v.action='deposit_allocation' and not exists(select 1 from public.pm_ledger where id=v_second and organisation_id=p_org and tenancy_id=v.tenancy_id and kind='credit' and amount_cents=-v_amount)) then raise exception 'Financial readback differs from the reviewed balances';end if;
 insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail) values(p_org,auth.uid(),'thabo_'||v.action,v_entry,'Confirmed financial action '||v.id);
 if v_second is not null then insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail) values(p_org,auth.uid(),'thabo_deposit_allocation_credit',v_second,'Paired deposit allocation '||v.id);end if;
 v_result:=(v_snapshot-'ledgerHash')||jsonb_build_object('status','recorded','id',v_entry,'pairedId',v_second,'replayed',false);
 update public.pm_thabo_financial_actions set completed_at=now(),result=v_result where id=v.id;
 return v_result;
end $$;
revoke all on function public.pm_thabo_prepare_financial(uuid,uuid,text,bigint,text),public.pm_thabo_finish_financial(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_prepare_financial(uuid,uuid,text,bigint,text),public.pm_thabo_finish_financial(uuid,uuid,boolean) to authenticated;


-- Maintain existing rent workflow classification for deposit allocations.
create or replace function public.pm_thabo_rent_snapshot(p_org uuid,p_tenancy uuid,p_rent bigint,p_receipt bigint,p_date date)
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
 select count(*), coalesce(sum(case when l.effective_on<=p_date and coalesce(o.kind,l.kind) not in ('deposit','deposit_refund','deposit_allocation') then l.amount_cents else 0 end),0)
 into v_count,v_balance from public.pm_ledger l left join public.pm_ledger o
  on o.id=l.reverses_id and o.organisation_id=p_org and o.tenancy_id=p_tenancy
  where l.organisation_id=p_org and l.tenancy_id=p_tenancy;
 return jsonb_build_object('tenant',v_tenant,'unit',v_unit,'property',v_site,'tenancyId',p_tenancy,
  'date',p_date,'month',v_month,'dueOn',v_month+(v_t.due_day-1),'rentCents',p_rent,'receiptCents',p_receipt,
  'balanceBefore',v_balance,'balanceAfter',v_balance+p_rent-p_receipt,'ledgerCount',v_count,
  'leaseRent',v_t.rent_cents,'startsOn',v_t.starts_on,'endsOn',v_t.ends_on);
end $$;

-- Maintain existing rent workflow classification for deposit allocations.
create or replace function public.pm_thabo_finish_rent_internal(p_org uuid,p_id uuid,p_confirm boolean)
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
 where l.organisation_id=p_org and l.tenancy_id=a.tenancy_id and l.effective_on<=a.action_date and coalesce(o.kind,l.kind) not in ('deposit','deposit_refund','deposit_allocation');
 if v_balance is distinct from (v_snapshot->>'balanceAfter')::bigint then raise exception 'Saved balance did not match the confirmed preview';end if;
 v_result:=jsonb_build_object('status','recorded','chargeId',v_charge,'receiptId',v_receipt,
  'tenant',v_snapshot->>'tenant','rentCents',a.rent_cents,'receiptCents',a.receipt_cents,
  'balanceAfter',v_balance,'date',a.action_date,'month',v_snapshot->'month');
 update public.pm_thabo_rent_actions set completed_at=now(),result=v_result where id=a.id;
 return v_result;
end $$;

revoke all on function public.pm_thabo_rent_snapshot(uuid,uuid,bigint,bigint,date),public.pm_thabo_finish_rent_internal(uuid,uuid,boolean) from public,anon,authenticated,service_role;
commit;
