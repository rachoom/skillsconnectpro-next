-- Staged, bounded financial action: one agreed monthly rent and one recorded payment.
-- Both records commit together; the existing monthly-rent source key prevents duplicate rent.
create or replace function public.pm_assistant_rent_payment(p_org uuid,p_tenancy uuid,p_month date,p_date date,p_rent bigint,p_payment bigint,p_key uuid,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare t public.pm_tenancies%rowtype; rent_row public.pm_ledger%rowtype; payment_row public.pm_ledger%rowtype; payment_result jsonb; rent_key text; payment_key text; receipt_id uuid; today date:=(now() at time zone 'Africa/Johannesburg')::date;
begin
 if auth.uid() is null or coalesce(public.business_role(p_org),'') not in ('owner','manager','finance') then raise exception 'Finance permission required';end if;
 if not public.pm_enabled(p_org,'rent') or p_confirm is distinct from true then raise exception 'Rental module and explicit confirmation required';end if;
 if p_month is null or p_date is null or p_key is null or p_rent is null or p_payment is null or p_month<>date_trunc('month',p_date)::date or p_date>today or p_rent<=0 or p_payment<=0 or p_payment>p_rent or p_rent>10000000000 then raise exception 'Invalid rent/payment details';end if;
 select * into t from public.pm_tenancies where organisation_id=p_org and id=p_tenancy for update;
 if t.id is null or t.starts_on>p_date or (t.ends_on is not null and t.ends_on<p_date) or t.rent_cents<>p_rent then raise exception 'Tenancy or agreed rent changed; review the request';end if;
 if not exists(select 1 from public.pm_units u join public.business_sites s on s.id=u.site_id and s.organisation_id=u.organisation_id where u.id=t.unit_id and u.organisation_id=p_org and u.archived_at is null and s.archived_at is null) then raise exception 'Rental unit unavailable';end if;
 rent_key:='rent:'||t.id||':'||to_char(p_month,'YYYY-MM');
 payment_key:='manual:assistant-'||p_key;
 select * into payment_row from public.pm_ledger where organisation_id=p_org and source_key=payment_key;
 if payment_row.id is not null then
  if payment_row.tenancy_id<>t.id or payment_row.kind<>'payment' or payment_row.amount_cents<>-p_payment or payment_row.effective_on<>p_date or exists(select 1 from public.pm_ledger where reverses_id=payment_row.id) then raise exception 'Payment request conflicts with existing receipt';end if;
  select * into rent_row from public.pm_ledger where organisation_id=p_org and source_key=rent_key;
  if rent_row.id is null or rent_row.amount_cents<>p_rent or exists(select 1 from public.pm_ledger where reverses_id=rent_row.id) then raise exception 'Existing rent was changed; review ledger';end if;
  return jsonb_build_object('rentId',rent_row.id,'paymentId',payment_row.id,'alreadyRecorded',true);
 end if;
 if exists(select 1 from public.pm_ledger where organisation_id=p_org and tenancy_id=t.id and kind='payment' and amount_cents=-p_payment and effective_on=p_date) then raise exception 'Possible duplicate payment; use the ledger to review before recording';end if;
 insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,due_on,description,source_key,actor_id)
 values(p_org,t.id,'rent',p_rent,p_month,p_month+(t.due_day-1),'Monthly rent '||to_char(p_month,'YYYY-MM'),rent_key,auth.uid()) on conflict(organisation_id,source_key) do nothing;
 select * into rent_row from public.pm_ledger where organisation_id=p_org and source_key=rent_key;
 if rent_row.id is null or rent_row.amount_cents<>p_rent or exists(select 1 from public.pm_ledger where reverses_id=rent_row.id) then raise exception 'Existing rent conflicts; review ledger';end if;
 payment_result:=public.pm_mutate(p_org,'ledger',jsonb_build_object('tenancyId',t.id,'kind','payment','amountCents',p_payment,'date',p_date,'description','Rent payment recorded via Thabo','key','assistant-'||p_key,'confirm',true));
 receipt_id:=(payment_result->>'id')::uuid;
 if receipt_id is null then raise exception 'Payment was not recorded';end if;
 insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail) values(p_org,auth.uid(),'assistant_rent_payment',rent_row.id,'Confirmed rent and payment recorded atomically');
 return jsonb_build_object('rentId',rent_row.id,'paymentId',receipt_id,'alreadyRecorded',false);
end $$;
revoke all on function public.pm_assistant_rent_payment(uuid,uuid,date,date,bigint,bigint,uuid,boolean) from public,anon;
grant execute on function public.pm_assistant_rent_payment(uuid,uuid,date,date,bigint,bigint,uuid,boolean) to authenticated;
