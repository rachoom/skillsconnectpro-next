-- Synthetic opening and usage checks; rollback only.
-- Run only against an isolated QA database. Always roll back.
begin;
select set_config('qa.owner',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at) values(current_setting('qa.owner')::uuid,'pm-lifecycle-'||current_setting('qa.owner')||'@example.invalid',now());
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
select set_config('qa.org',public.business_create('Disposable PM lifecycle audit','Property management')::text,true);
select public.pm_mutate(current_setting('qa.org')::uuid,'activate','{}');
select set_config('qa.site',(public.pm_mutate(current_setting('qa.org')::uuid,'site','{"name":"Lifecycle Court"}')->>'id'),true);
select set_config('qa.unit',(public.pm_mutate(current_setting('qa.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','Flat A','rentCents',150000))->>'id'),true);
select set_config('qa.tenant',(public.pm_mutate(current_setting('qa.org')::uuid,'tenant','{"name":"Synthetic Tenant"}')->>'id'),true);
select set_config('qa.lease',(public.pm_mutate(current_setting('qa.org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('qa.unit'),'tenantId',current_setting('qa.tenant'),'startsOn','2026-01-01','rentCents',150000,'dueDay',1))->>'id'),true);

select public.pm_mutate(current_setting('qa.org')::uuid,'end_tenancy',jsonb_build_object('id',current_setting('qa.lease'),'endsOn','2026-02-28'));
select set_config('qa.t2',(public.pm_mutate(current_setting('qa.org')::uuid,'tenant','{"name":"QA New Occupant"}')->>'id'),true);
select set_config('qa.l2',(public.pm_mutate(current_setting('qa.org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('qa.unit'),'tenantId',current_setting('qa.t2'),'startsOn','2026-03-01','rentCents',150000,'dueDay',1))->>'id'),true);
select set_config('qa.meter',(public.pm_mutate(current_setting('qa.org')::uuid,'meter',jsonb_build_object('unitId',current_setting('qa.unit'),'name','QA Meter','kind','water','tariffCents',3745,'initial',100,'date','2026-01-01','confirm',true))->>'id'),true);
select public.pm_mutate(current_setting('qa.org')::uuid,'reading',jsonb_build_object('tenancyId',current_setting('qa.lease'),'meterId',current_setting('qa.meter'),'date','2026-01-31','current',110,'confirm',true));

do $$ declare p jsonb:=jsonb_build_object('tenancyId',current_setting('qa.l2'),'meterId',current_setting('qa.meter'),'date','2026-03-31','current',130,'confirm',true); begin
 begin perform public.pm_mutate(current_setting('qa.org')::uuid,'reading',p); raise exception 'TEST FAILURE missing opening accepted'; exception when others then if sqlerrm<>'Enter the actual meter reading at the start of this tenancy before calculating a charge' then raise;end if;end;
 begin perform public.pm_mutate(current_setting('qa.org')::uuid,'reading',p||'{"tenancyOpening":109}'); raise exception 'TEST FAILURE impossible opening accepted'; exception when others then if sqlerrm not like 'Tenancy opening reading must be between%' then raise;end if;end;
 begin perform public.pm_mutate(current_setting('qa.org')::uuid,'reading',p||'{"tenancyOpening":120,"current":130.0001}'); raise exception 'TEST FAILURE hidden meter rounding accepted'; exception when others then if sqlerrm not like 'Current reading must be a non-negative%' then raise;end if;end;
 perform set_config('qa.read',(public.pm_mutate(current_setting('qa.org')::uuid,'reading',p||'{"tenancyOpening":120}')->>'id'),true);
 if not exists(select 1 from public.pm_readings where id=current_setting('qa.read')::uuid and previous=120 and current_value=130 and consumption=10 and amount_cents=37450 and reset_note like 'Confirmed tenancy opening%') then raise exception 'Wrong tenancy utility charge';end if;
 perform public.pm_mutate(current_setting('qa.org')::uuid,'post_reading',jsonb_build_object('id',current_setting('qa.read'),'confirm',true));
 begin perform public.pm_mutate(current_setting('qa.org')::uuid,'post_reading',jsonb_build_object('id',current_setting('qa.read'),'confirm',true)); raise exception 'TEST FAILURE duplicate bill'; exception when others then if sqlerrm<>'Reading already billed, zero charge, or unavailable' then raise;end if;end;
 if (select count(*) from public.pm_ledger where organisation_id=current_setting('qa.org')::uuid and tenancy_id=current_setting('qa.l2')::uuid and kind='utility' and amount_cents=37450)<>1 then raise exception 'Wrong utility ledger';end if;
 begin perform public.pm_mutate(current_setting('qa.org')::uuid,'reading',p||'{"tenancyOpening":130,"current":135,"date":"2026-04-30"}'); raise exception 'TEST FAILURE second opening accepted';exception when others then if sqlerrm<>'A tenancy opening reading is only needed when the previous reading predates this tenancy' then raise;end if;end;
 perform public.pm_mutate(current_setting('qa.org')::uuid,'reading',p||'{"current":135,"date":"2026-04-30"}');
 if not exists(select 1 from public.pm_readings where meter_id=current_setting('qa.meter')::uuid and reading_on='2026-04-30' and amount_cents=18725) then raise exception 'Subsequent charge wrong';end if;
end $$;
select 'PASS: previous occupant consumption excluded; R374.50 posted once; subsequent usage calculated correctly; invalid opening and excess precision rejected' as result;
rollback;