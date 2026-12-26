-- Run only against an isolated QA database. Always roll back.
begin;
select set_config('qa.owner',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at) values(current_setting('qa.owner')::uuid,'pm-lifecycle-'||current_setting('qa.owner')||'@example.invalid',now());
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
select set_config('qa.org',public.business_create('Disposable PM lifecycle audit','Property management')::text,true);
select public.pm_mutate(current_setting('qa.org')::uuid,'activate','{}');
select set_config('qa.site',(public.pm_mutate(current_setting('qa.org')::uuid,'site','{"name":"Lifecycle Court"}')->>'id'),true);
select set_config('qa.unit',(public.pm_mutate(current_setting('qa.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','Flat A','rentCents',500000))->>'id'),true);
select set_config('qa.tenant',(public.pm_mutate(current_setting('qa.org')::uuid,'tenant','{"name":"Synthetic Tenant"}')->>'id'),true);
select set_config('qa.lease',(public.pm_mutate(current_setting('qa.org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('qa.unit'),'tenantId',current_setting('qa.tenant'),'startsOn','2026-01-01','rentCents',500000,'dueDay',1))->>'id'),true);

do $$ declare o uuid:=current_setting('qa.org')::uuid; l uuid:=current_setting('qa.lease')::uuid; k uuid:=gen_random_uuid(); d date:=(now() at time zone 'Africa/Johannesburg')::date; m date:=date_trunc('month',d)::date; a jsonb; b jsonb;
begin
 begin perform public.pm_assistant_rent_payment(o,l,m,d,500000,200000,k,false);raise exception 'TEST FAIL no confirmation';exception when others then if sqlerrm not like 'Rental module and explicit confirmation required%' then raise;end if;end;
 begin perform public.pm_assistant_rent_payment(o,l,m,d,600000,200000,k,true);raise exception 'TEST FAIL incorrect rent';exception when others then if sqlerrm not like 'Tenancy or agreed rent changed%' then raise;end if;end;
 a:=public.pm_assistant_rent_payment(o,l,m,d,500000,200000,k,true);
 b:=public.pm_assistant_rent_payment(o,l,m,d,500000,200000,k,true);
 if a->>'paymentId' is null or a->>'paymentId' is distinct from b->>'paymentId' or (b->>'alreadyRecorded')::boolean is not true then raise exception 'TEST FAIL replay';end if;
 if (select count(*) from public.pm_ledger where organisation_id=o)<>2 or (select sum(amount_cents) from public.pm_ledger where organisation_id=o)<>300000 then raise exception 'TEST FAIL ledger sum or count';end if;
 begin perform public.pm_assistant_rent_payment(o,l,m,d,500000,200000,gen_random_uuid(),true);raise exception 'TEST FAIL duplicate';exception when others then if sqlerrm not like 'Possible duplicate payment%' then raise;end if;end;
 begin perform public.pm_assistant_rent_payment(gen_random_uuid(),l,m,d,500000,200000,k,true);raise exception 'TEST FAIL foreign org';exception when others then if sqlerrm not like 'Finance permission required%' then raise;end if;end;
end $$;
select 'PASS: confirmed rent/payment, 300000 cents, exact retry, duplicate, wrong rent, missing confirmation, foreign organisation protected' as result;
rollback;