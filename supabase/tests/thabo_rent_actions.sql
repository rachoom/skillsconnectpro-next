-- Run in isolated staging only. Fixtures and all ledger writes roll back.
begin;
select set_config('qa.owner',gen_random_uuid()::text,true),set_config('qa.viewer',gen_random_uuid()::text,true),set_config('qa.other',gen_random_uuid()::text,true),set_config('qa.unlisted',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at)
select id::uuid,'thabo-qa-'||id||'@example.invalid',now() from unnest(array[current_setting('qa.owner'),current_setting('qa.viewer'),current_setting('qa.other'),current_setting('qa.unlisted')]) id;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
select set_config('qa.org',public.business_create('Thabo QA Rollback','Property management')::text,true);
select public.pm_mutate(current_setting('qa.org')::uuid,'activate','{}');
select set_config('qa.site',(public.pm_mutate(current_setting('qa.org')::uuid,'site','{"name":"QA Court"}')->>'id'),true);
select set_config('qa.unit',(public.pm_mutate(current_setting('qa.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','QA Unit 1','rentCents',500000))->>'id'),true);
select set_config('qa.tenant',(public.pm_mutate(current_setting('qa.org')::uuid,'tenant','{"name":"Fictional QA Tenant"}')->>'id'),true);
select set_config('qa.lease',(public.pm_mutate(current_setting('qa.org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('qa.unit'),'tenantId',current_setting('qa.tenant'),'startsOn',(now() at time zone 'Africa/Johannesburg')::date-50,'rentCents',500000,'dueDay',1))->>'id'),true);
reset role;
insert into public.business_memberships(organisation_id,user_id,role) values(current_setting('qa.org')::uuid,current_setting('qa.viewer')::uuid,'viewer'),(current_setting('qa.org')::uuid,current_setting('qa.other')::uuid,'finance'),(current_setting('qa.org')::uuid,current_setting('qa.unlisted')::uuid,'finance');
insert into public.pm_thabo_rent_pilot_grants(organisation_id,actor_id,test_tenant_name,expires_at,enabled) values (current_setting('qa.org')::uuid,current_setting('qa.owner')::uuid,'Fictional QA Tenant',now()+interval '1 day',true),(current_setting('qa.org')::uuid,current_setting('qa.other')::uuid,'Fictional QA Tenant',now()+interval '1 day',true);
update public.pm_thabo_rent_pilot_grants set test_tenancy_id=current_setting('qa.lease')::uuid where organisation_id=current_setting('qa.org')::uuid;
set local role authenticated;
-- A test expense requires a decision, persists once and is read back by ID.
do $$
declare o uuid:=current_setting('qa.org')::uuid; t uuid:=current_setting('qa.lease')::uuid;
  v jsonb:='{"label":"Thabo Test Brass hinge","amountCents":6405}';
  p uuid; d uuid; a jsonb; b jsonb;
begin
 p:=(public.pm_thabo_prepare_operation(o,t,'expense',v)->>'id')::uuid;
 if exists(select 1 from public.pm_expenses where organisation_id=o) then raise exception 'Expense at preview'; end if;
 a:=public.pm_thabo_finish_operation(o,p,false);
 if a->>'status' is distinct from 'cancelled' or exists(select 1 from public.pm_expenses where organisation_id=o) then raise exception 'Expense cancellation';end if;
 p:=(public.pm_thabo_prepare_operation(o,t,'expense',v)->>'id')::uuid;
 d:=(public.pm_thabo_prepare_operation(o,t,'expense',v)->>'id')::uuid;
 a:=public.pm_thabo_finish_operation(o,p,true);
 b:=public.pm_thabo_finish_operation(o,p,true);
 if a->>'status' is distinct from 'recorded' or b->>'replayed' is distinct from 'true' or a->>'id' is distinct from b->>'id' then raise exception 'Expense replay'; end if;
 begin
  perform public.pm_thabo_finish_operation(o,d,true);
  raise exception 'Duplicated expense';
 exception when raise_exception then if sqlerrm not like 'Matching test record already exists%' then raise; end if; end;
 if (select count(*) from public.pm_expenses where organisation_id=o)<>1 or not exists(
  select 1 from public.pm_expenses where organisation_id=o and id=(a->>'id')::uuid and unit_id=current_setting('qa.unit')::uuid
   and site_id=current_setting('qa.site')::uuid and amount_cents=6405 and description='Thabo Test Brass hinge'
   and effective_on=(now() at time zone 'Africa/Johannesburg')::date and voided_at is null
 ) then raise exception 'Expense mismatch'; end if;
end $$;

do $$
declare o uuid:=current_setting('qa.org')::uuid; t uuid:=current_setting('qa.lease')::uuid;
 a jsonb; b jsonb; p uuid; stale uuid; cancelled uuid; expired uuid; revoked uuid; date_today date:=(now() at time zone 'Africa/Johannesburg')::date;
begin
 if has_table_privilege('authenticated','public.pm_thabo_rent_actions','SELECT') or has_function_privilege('anon','public.pm_thabo_prepare_rent(uuid,uuid,bigint,bigint)','EXECUTE') or has_function_privilege('authenticated','public.pm_thabo_rent_snapshot(uuid,uuid,bigint,bigint,date)','EXECUTE') then raise exception 'Unsafe direct privilege';end if;
 if has_table_privilege('authenticated','public.pm_thabo_rent_pilot_grants','SELECT') or has_table_privilege('authenticated','public.pm_thabo_rent_pilot_grants','INSERT') or has_function_privilege('authenticated','public.pm_thabo_prepare_rent_internal(uuid,uuid,bigint,bigint)','EXECUTE') or has_function_privilege('authenticated','public.pm_thabo_finish_rent_internal(uuid,uuid,boolean)','EXECUTE') or has_function_privilege('anon','public.pm_thabo_rent_pilot_enabled(uuid)','EXECUTE') then raise exception 'Unsafe pilot privilege';end if;
 if not public.pm_thabo_rent_pilot_enabled(o) then raise exception 'Eligible pilot denied';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.unlisted'),true);
 if public.pm_thabo_rent_pilot_enabled(o) then raise exception 'Unlisted user admitted';end if;
 begin perform public.pm_thabo_prepare_rent(o,t,500000,200000);raise exception 'unlisted writer accepted';exception when raise_exception then if sqlerrm<>'Thabo rental pilot access is not enabled for this account.' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 -- Force the second write to fail by occupying its unique source key on another
 -- synthetic tenancy. The preceding charge and its audit must also roll back.
 begin
  declare u2 uuid; n2 uuid; t2 uuid; p2 uuid;
  begin
   u2:=(public.pm_mutate(o,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','QA Unit 2','rentCents',500000))->>'id')::uuid;
   n2:=(public.pm_mutate(o,'tenant','{"name":"Second Fictional Tenant"}')->>'id')::uuid;
   t2:=(public.pm_mutate(o,'tenancy',jsonb_build_object('unitId',u2,'tenantId',n2,'startsOn',date_today-50,'rentCents',500000,'dueDay',1))->>'id')::uuid;
   begin perform public.pm_thabo_prepare_rent(o,t2,500000,200000);raise exception 'Non-test tenant accepted';exception when raise_exception then if sqlerrm<>'During this pilot, rental actions are restricted to the designated test tenant.' then raise;end if;end;
   p2:=(public.pm_thabo_prepare_rent(o,t,500000,200000)->>'id')::uuid;
   perform public.pm_mutate(o,'ledger',jsonb_build_object('kind','payment','tenancyId',t2,'amountCents',100,'date',date_today,'description','QA key collision','key','thabo:'||p2,'confirm',true));
   begin
    perform public.pm_thabo_finish_rent(o,p2,true);
    raise exception 'forced second write did not fail';
   exception when raise_exception then if sqlerrm<>'Receipt was not saved' and sqlerrm not like 'This financial record was already saved with different details%' then raise;end if;end;
   if exists(select 1 from public.pm_ledger where organisation_id=o and tenancy_id=t)
    or exists(select 1 from public.pm_audit where organisation_id=o and action='thabo_rent_charge') then raise exception 'partial rent entry or audit survived';end if;
  end;
  raise exception 'rollback QA collision subtest';
 exception when raise_exception then if sqlerrm<>'rollback QA collision subtest' then raise;end if;end;
 a:=public.pm_thabo_prepare_rent(o,t,500000,200000);p:=(a->>'id')::uuid;
 if (a->>'balanceAfter')::bigint<>300000 or exists(select 1 from public.pm_ledger where organisation_id=o) then raise exception 'Preview altered ledger or incorrect balance';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.viewer'),true);
 begin perform public.pm_thabo_finish_rent(o,p,true);raise exception 'viewer write accepted';exception when raise_exception then if sqlerrm<>'Finance permission required' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 begin perform public.pm_thabo_finish_rent(o,p,true);raise exception 'other actor token accepted';exception when raise_exception then if sqlerrm<>'Action unavailable' then raise;end if;end;
 begin perform public.pm_thabo_prepare_rent(gen_random_uuid(),t,500000,200000);raise exception 'foreign organisation accepted';exception when raise_exception then if sqlerrm<>'Finance permission required' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 begin perform public.pm_thabo_prepare_rent(o,t,499999,200000);raise exception 'mismatched rent accepted';exception when raise_exception then if sqlerrm not like 'Requested rent differs%' then raise;end if;end;
 b:=public.pm_thabo_finish_rent(o,p,true);
 if b->>'status'<>'recorded' or (b->>'balanceAfter')::bigint<>300000 or (select count(*) from public.pm_ledger where organisation_id=o)<>2
 or not exists(select 1 from public.pm_ledger where id=(b->>'chargeId')::uuid and kind='rent' and amount_cents=500000)
 or not exists(select 1 from public.pm_ledger where id=(b->>'receiptId')::uuid and kind='payment' and amount_cents=-200000)
 or (select count(*) from public.pm_audit where organisation_id=o and action in ('thabo_rent_charge','thabo_rent_receipt'))<>2 then raise exception 'Ledger or audit result incorrect';end if;
 b:=public.pm_thabo_finish_rent(o,p,true);
 if b->>'replayed'<>'true' or (select count(*) from public.pm_ledger where organisation_id=o)<>2 then raise exception 'Replay duplicated entries';end if;
 begin perform public.pm_thabo_prepare_rent(o,t,500000,0);raise exception 'duplicate charge accepted';exception when raise_exception then if sqlerrm not like 'Rent is already recorded%' then raise;end if;end;
 begin perform public.pm_thabo_prepare_rent(o,t,0,200000);raise exception 'duplicate receipt accepted';exception when raise_exception then if sqlerrm not like 'A matching receipt%' then raise;end if;end;
 cancelled:=(public.pm_thabo_prepare_rent(o,t,0,10000)->>'id')::uuid;
 perform public.pm_thabo_finish_rent(o,cancelled,false);
 begin perform public.pm_thabo_finish_rent(o,cancelled,true);raise exception 'cancelled action accepted';exception when raise_exception then if sqlerrm not like 'Action expired or cancelled%' then raise;end if;end;
 stale:=(public.pm_thabo_prepare_rent(o,t,0,15000)->>'id')::uuid;
 perform public.pm_mutate(o,'ledger',jsonb_build_object('kind','payment','tenancyId',t,'amountCents',2000,'date',date_today,'description','QA manual receipt','key',gen_random_uuid(),'confirm',true));
 begin perform public.pm_thabo_finish_rent(o,stale,true);raise exception 'stale action accepted';exception when raise_exception then if sqlerrm not like 'The tenancy or ledger changed%' then raise;end if;end;
 begin perform public.pm_thabo_prepare_rent(o,t,0,2000);raise exception 'manual duplicate accepted';exception when raise_exception then if sqlerrm not like 'A matching receipt%' then raise;end if;end;
 if (select count(*) from public.pm_ledger where organisation_id=o)<>3 then raise exception 'unexpected ledger writes';end if;
 expired:=(public.pm_thabo_prepare_rent(o,t,0,16000)->>'id')::uuid;
 perform set_config('qa.expired',expired::text,true);
 revoked:=(public.pm_thabo_prepare_rent(o,t,0,17000)->>'id')::uuid;
 perform set_config('qa.revoked',revoked::text,true);
end $$;
reset role;
update public.pm_thabo_rent_pilot_grants set enabled=false where organisation_id=current_setting('qa.org')::uuid and actor_id=current_setting('qa.owner')::uuid;
set local role authenticated;
do $$begin
 if public.pm_thabo_rent_pilot_enabled(current_setting('qa.org')::uuid) then raise exception 'Revoked grant is enabled';end if;
 begin perform public.pm_thabo_finish_rent(current_setting('qa.org')::uuid,current_setting('qa.revoked')::uuid,true);raise exception 'revoked pilot accepted';exception when raise_exception then if sqlerrm<>'Thabo rental pilot access is not enabled for this account.' then raise;end if;end;
end$$;
reset role;
update public.pm_thabo_rent_pilot_grants set enabled=true where organisation_id=current_setting('qa.org')::uuid and actor_id=current_setting('qa.owner')::uuid;
update public.pm_thabo_rent_actions set expires_at=now()-interval '1 second' where id=current_setting('qa.expired')::uuid;
set local role authenticated;
do $$begin
 begin perform public.pm_thabo_finish_rent(current_setting('qa.org')::uuid,current_setting('qa.expired')::uuid,true);raise exception 'expired action accepted';
 exception when raise_exception then if sqlerrm not like 'Action expired or cancelled%' then raise;end if;end;
end$$;
reset role;
select 'PASS: default-deny pilot, test-tenant scope, revoked grant, preview, atomic posting and forced rollback, R3000 balance, audit, replay, duplicate prevention, permissions, cancellation, expiry, stale ledger' as result;
rollback;

