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
select set_config('qa.repair',(public.pm_mutate(current_setting('qa.org')::uuid,'maintenance',jsonb_build_object('unitId',current_setting('qa.unit'),'tenancyId',current_setting('qa.lease'),'title','Valid plumbing repair','description','QA authorised active tenancy repair'))->>'id'),true);
do $$ begin
 perform public.pm_mutate(current_setting('qa.org')::uuid,'end_tenancy',jsonb_build_object('id',current_setting('qa.lease'),'endsOn','2026-02-01'));
 begin
  perform public.pm_mutate(current_setting('qa.org')::uuid,'maintenance',jsonb_build_object('unitId',current_setting('qa.unit'),'tenancyId',current_setting('qa.lease'),'title','Ended lease repair','description','Must reject ended tenancy'));
  raise exception 'TEST FAILURE: ended tenancy repair accepted';
 exception when others then if sqlerrm<>'The selected tenancy is not currently active for this unit' then raise; end if;end;
 perform public.pm_mutate(current_setting('qa.org')::uuid,'archive_unit',jsonb_build_object('id',current_setting('qa.unit')));
 begin
  perform public.pm_mutate(current_setting('qa.org')::uuid,'maintenance',jsonb_build_object('unitId',current_setting('qa.unit'),'title','Archived rental unit','description','Must reject archived unit'));
  raise exception 'TEST FAILURE: archived unit repair accepted';
 exception when others then if sqlerrm<>'This rental unit is archived or does not belong to this property' then raise; end if;end;
 perform public.business_set_request_status(current_setting('qa.org')::uuid,current_setting('qa.repair')::uuid,'cancelled');
 if not exists(select 1 from public.business_requests where id=current_setting('qa.repair')::uuid and status='cancelled') then raise exception 'Historical repair cannot be closed';end if;
 perform public.pm_mutate(current_setting('qa.org')::uuid,'archive_site',jsonb_build_object('id',current_setting('qa.site')));
 begin
  perform public.pm_mutate(current_setting('qa.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','After archive','rentCents',1000));
  raise exception 'TEST FAILURE: archived property accepted unit';
 exception when others then if sqlerrm<>'Cannot add or move a rental unit to an archived property' then raise; end if;end;
end $$;
select 'PASS: active repair accepted; ended lease, archived unit and archived site rejected; historical cancellation permitted' as outcome;
rollback;
