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
-- New financial scope must not be inherited even by an already authorised owner.
do $$begin
 if has_table_privilege('authenticated','public.pm_thabo_financial_actions','SELECT') or has_function_privilege('anon','public.pm_thabo_prepare_financial(uuid,uuid,text,bigint,text)','EXECUTE') or has_function_privilege('authenticated','public.pm_thabo_financial_snapshot(uuid,uuid,text,bigint,text,date)','EXECUTE') then raise exception 'Unsafe financial privilege';end if;
 begin perform public.pm_thabo_prepare_financial(current_setting('qa.org')::uuid,current_setting('qa.lease')::uuid,'deposit_receipt',150000,null);raise exception 'default grant inherited';exception when raise_exception then if sqlerrm not like 'Financial action pilot is not enabled%' then raise;end if;end;
end$$;
reset role;
update public.pm_thabo_rent_pilot_grants set financial_test_enabled=true where organisation_id=current_setting('qa.org')::uuid and actor_id in (current_setting('qa.owner')::uuid,current_setting('qa.other')::uuid);
set local role authenticated;
do $$
declare o uuid:=current_setting('qa.org')::uuid;t uuid:=current_setting('qa.lease')::uuid;
 p jsonb;q jsonb;r jsonb;d date:=(now() at time zone 'Africa/Johannesburg')::date;orig uuid;
 u2 uuid;n2 uuid;t2 uuid;
begin
 -- Positive rental balance and one actual payment, intentionally distinct from deposit.
 perform public.pm_thabo_finish_rent(o,(public.pm_thabo_prepare_rent(o,t,500000,200000)->>'id')::uuid,true);
 p:=public.pm_thabo_prepare_financial(o,t,'deposit_receipt',150000,null);
 if (p->>'depositBefore')::bigint<>0 or (p->>'depositAfter')::bigint<>150000 or (p->>'balanceAfter')::bigint<>300000 or (select count(*) from public.pm_ledger where organisation_id=o)<>2 then raise exception 'Wrong deposit preview';end if;
 perform public.pm_thabo_finish_financial(o,(p->>'id')::uuid,false);
 begin perform public.pm_thabo_finish_financial(o,(p->>'id')::uuid,true);raise exception 'cancel accepted';exception when raise_exception then if sqlerrm not like 'Financial preview expired%' then raise;end if;end;
 p:=public.pm_thabo_prepare_financial(o,t,'deposit_receipt',150000,null);
 q:=public.pm_thabo_prepare_financial(o,t,'deposit_receipt',150000,null);
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 begin perform public.pm_thabo_finish_financial(o,(p->>'id')::uuid,true);raise exception 'wrong actor accepted';exception when raise_exception then if sqlerrm<>'Financial action unavailable' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 r:=public.pm_thabo_finish_financial(o,(p->>'id')::uuid,true);
 if r->>'status'<>'recorded' or not exists(select 1 from public.pm_ledger where id=(r->>'id')::uuid and tenancy_id=t and kind='deposit' and amount_cents=150000) then raise exception 'deposit not saved';end if;
 r:=public.pm_thabo_finish_financial(o,(p->>'id')::uuid,true);
 if r->>'replayed'<>'true' or (select count(*) from public.pm_ledger where organisation_id=o)<>3 then raise exception 'deposit duplicate';end if;
 begin perform public.pm_thabo_finish_financial(o,(q->>'id')::uuid,true);raise exception 'second deposit accepted';exception when raise_exception then if sqlerrm not like 'Matching financial record%' then raise;end if;end;
 begin perform public.pm_thabo_prepare_financial(o,t,'deposit_refund',150001,null);raise exception 'overdraw accepted';exception when raise_exception then if sqlerrm<>'Deposit held is insufficient' then raise;end if;end;
 p:=public.pm_thabo_prepare_financial(o,t,'deposit_refund',30000,null);
 r:=public.pm_thabo_finish_financial(o,(p->>'id')::uuid,true);
 if (r->>'depositAfter')::bigint<>120000 or (r->>'balanceAfter')::bigint<>300000 or not exists(select 1 from public.pm_ledger where id=(r->>'id')::uuid and kind='deposit_refund' and amount_cents=-30000) then raise exception 'refund misclassified';end if;
 p:=public.pm_thabo_prepare_financial(o,t,'deposit_allocation',10000,null);
 r:=public.pm_thabo_finish_financial(o,(p->>'id')::uuid,true);
 if (r->>'depositAfter')::bigint<>110000 or (r->>'balanceAfter')::bigint<>290000 or not exists(select 1 from public.pm_ledger where id=(r->>'id')::uuid and kind='deposit_allocation' and amount_cents=-10000) or not exists(select 1 from public.pm_ledger where id=(r->>'pairedId')::uuid and kind='credit' and amount_cents=-10000) then raise exception 'allocation not paired';end if;
 begin perform public.pm_mutate(o,'reverse',jsonb_build_object('id',r->>'pairedId','reason','test unsafe one-sided correction','confirm',true));raise exception 'single half reversed';exception when raise_exception then if sqlerrm not like 'Deposit allocations require%' then raise;end if;end;
 begin perform public.pm_mutate(o,'reverse',jsonb_build_object('id',r->>'id','reason','test unsafe one-sided correction','confirm',true));raise exception 'single half reversed';exception when raise_exception then if sqlerrm not like 'Deposit allocations require%' then raise;end if;end;
 -- Existing rent snapshots must exclude internal deposit debit.
 p:=public.pm_thabo_prepare_rent(o,t,0,1000);
 if (p->>'balanceBefore')::bigint<>290000 or (p->>'balanceAfter')::bigint<>289000 then raise exception 'existing rental calculation broken';end if;
 perform public.pm_thabo_finish_rent(o,(p->>'id')::uuid,false);
 p:=public.pm_thabo_prepare_financial(o,t,'rent_credit',7500,null);
 r:=public.pm_thabo_finish_financial(o,(p->>'id')::uuid,true);
 if (r->>'balanceAfter')::bigint<>282500 or (r->>'depositAfter')::bigint<>110000 or not exists(select 1 from public.pm_ledger where id=(r->>'id')::uuid and kind='credit' and amount_cents=-7500) then raise exception 'credit incorrect';end if;
 begin perform public.pm_thabo_prepare_financial(o,t,'payment_reversal',null,null);raise exception 'reason omitted';exception when raise_exception then if sqlerrm<>'Give a correction reason' then raise;end if;end;
 p:=public.pm_thabo_prepare_financial(o,t,'payment_reversal',null,'Duplicate bank receipt');
 orig:=(p->>'originalId')::uuid;
 r:=public.pm_thabo_finish_financial(o,(p->>'id')::uuid,true);
 if (r->>'balanceAfter')::bigint<>482500 or (r->>'depositAfter')::bigint<>110000 or not exists(select 1 from public.pm_ledger where id=(r->>'id')::uuid and kind='reversal' and amount_cents=200000 and reverses_id=orig) then raise exception 'payment reversal failed';end if;
 begin perform public.pm_thabo_prepare_financial(o,t,'payment_reversal',null,'Duplicate bank receipt');raise exception 'reversed previous payment';exception when raise_exception then if sqlerrm not like 'Latest payment is unavailable%' then raise;end if;end;
 p:=public.pm_thabo_prepare_financial(o,t,'rent_credit',1000,null);
 perform public.pm_mutate(o,'ledger',jsonb_build_object('kind','payment','tenancyId',t,'amountCents',1234,'date',d,'description','QA manual receipt','key',gen_random_uuid(),'confirm',true));
 begin perform public.pm_thabo_finish_financial(o,(p->>'id')::uuid,true);raise exception 'stale accepted';exception when raise_exception then if sqlerrm not like 'Tenancy or ledger changed%' then raise;end if;end;
 u2:=(public.pm_mutate(o,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','QA Unit 2','rentCents',500000))->>'id')::uuid;
 n2:=(public.pm_mutate(o,'tenant','{"name":"Second Fictional Tenant"}')->>'id')::uuid;
 t2:=(public.pm_mutate(o,'tenancy',jsonb_build_object('unitId',u2,'tenantId',n2,'startsOn',d-50,'rentCents',500000,'dueDay',1))->>'id')::uuid;
 begin perform public.pm_thabo_prepare_financial(o,t2,'deposit_receipt',10000,null);raise exception 'real scope inherited';exception when raise_exception then if sqlerrm not like 'Financial action pilot is not enabled%' then raise;end if;end;
 perform set_config('qa.real',t2::text,true);
 p:=public.pm_thabo_prepare_financial(o,t,'deposit_refund',2000,null);
 perform set_config('qa.revoked_finance',p->>'id',true);
 p:=public.pm_thabo_prepare_financial(o,t,'deposit_allocation',2222,null);
 perform set_config('qa.force_failure',p->>'id',true);
end $$;
-- Forced failure on the second half of an allocation. An unrelated tenancy
-- owns the exact second source key; the first deposit debit must roll back.
reset role;
insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,description,source_key,actor_id)
 values(current_setting('qa.org')::uuid,current_setting('qa.real')::uuid,'credit',-1,(now() at time zone 'Africa/Johannesburg')::date,'QA collision','thabo-allocation:'||current_setting('qa.force_failure')||':credit',current_setting('qa.owner')::uuid);
set local role authenticated;
do $$begin
 begin perform public.pm_thabo_finish_financial(current_setting('qa.org')::uuid,current_setting('qa.force_failure')::uuid,true);raise exception 'forced second half did not fail';exception when unique_violation then null;end;
 if exists(select 1 from public.pm_ledger where source_key='thabo-allocation:'||current_setting('qa.force_failure')||':deposit') then raise exception 'partial allocation survived';end if;
end$$;
reset role;
update public.pm_thabo_rent_pilot_grants set financial_test_enabled=false,owner_ledger_enabled=true where organisation_id=current_setting('qa.org')::uuid and actor_id=current_setting('qa.owner')::uuid;
set local role authenticated;
do $$begin
 begin perform public.pm_thabo_finish_financial(current_setting('qa.org')::uuid,current_setting('qa.revoked_finance')::uuid,true);raise exception 'revoked financial preview accepted';exception when raise_exception then if sqlerrm not like 'Financial action pilot is not enabled%' then raise;end if;end;
 begin perform public.pm_thabo_prepare_financial(current_setting('qa.org')::uuid,current_setting('qa.real')::uuid,'deposit_receipt',10000,null);raise exception 'existing real ledger scope inherited';exception when raise_exception then if sqlerrm not like 'Financial action pilot is not enabled%' then raise;end if;end;
end$$;
reset role;
update public.pm_thabo_rent_pilot_grants set financial_real_enabled=true where organisation_id=current_setting('qa.org')::uuid and actor_id=current_setting('qa.owner')::uuid;
set local role authenticated;
do $$declare p jsonb; r jsonb;begin
 p:=public.pm_thabo_prepare_financial(current_setting('qa.org')::uuid,current_setting('qa.real')::uuid,'deposit_receipt',10000,null);
 if p->>'testOnly'<>'false' then raise exception 'real preview mislabelled';end if;
 r:=public.pm_thabo_finish_financial(current_setting('qa.org')::uuid,(p->>'id')::uuid,true);
 if r->>'status'<>'recorded' or (r->>'depositAfter')::bigint<>10000 then raise exception 'scoped real simulation failed';end if;
end$$;
reset role;
select 'PASS: five financial operations, scope, no preview write, cancellation, replay, correct balances, paired rollback, reason, cross-actor, stale and revoked grants' as result;
rollback;
