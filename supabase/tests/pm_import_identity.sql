-- Synthetic import identity and atomicity checks; rollback only.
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

select public.pm_import(current_setting('qa.org')::uuid,repeat('a',64),'[{"property":"QA Import Court","unit":"A","tenant":"QA Same Name","rentCents":"10000","start":"2026-01-01"},{"property":"QA Import Court","unit":"B","tenant":"QA Same Name","rentCents":"20000","start":"2026-01-01"}]');

do $$ begin
 if (select count(*) from public.pm_tenants where organisation_id=current_setting('qa.org')::uuid and name='QA Same Name')<>2 then raise exception 'Two tenants were merged';end if;
 if (select count(distinct tenant_id) from public.pm_tenancies where organisation_id=current_setting('qa.org')::uuid and tenant_id in (select id from public.pm_tenants where organisation_id=current_setting('qa.org')::uuid and name='QA Same Name'))<>2 then raise exception 'Leases not separate';end if;
 if (public.pm_import(current_setting('qa.org')::uuid,repeat('a',64),'[{"property":"QA Import Court","unit":"A","tenant":"QA Same Name","rentCents":"10000","start":"2026-01-01"}]')->>'alreadyImported')::boolean is distinct from true then raise exception 'Import replay not recognised';end if;
 perform public.pm_import(current_setting('qa.org')::uuid,repeat('b',64),'[{"property":"QA Import Court","unit":"A","tenant":"QA Same Name","rentCents":"10000","start":"2026-01-01"},{"property":"QA Import Court","unit":"B","tenant":"QA Same Name","rentCents":"20000","start":"2026-01-01"}]');
 if (select count(*) from public.pm_tenants where organisation_id=current_setting('qa.org')::uuid and name='QA Same Name')<>2 then raise exception 'New batch duplicated tenants';end if;
 begin perform public.pm_import(current_setting('qa.org')::uuid,repeat('c',64),'[{"property":"QA Atomic Court","unit":"A","tenant":"QA Other","rentCents":"10000","start":"2026-01-01"},{"property":"QA Atomic Court","unit":"B","tenant":"QA Broken","rentCents":"10000"}]'); raise exception 'TEST FAILURE invalid row accepted';exception when others then if sqlerrm<>'Occupancy start is required for a tenant import' then raise;end if;end;
 if exists(select 1 from public.business_sites where organisation_id=current_setting('qa.org')::uuid and name='QA Atomic Court') then raise exception 'Partial import persisted';end if;
end $$;
select 'PASS: same-name tenants isolated; exact and revised-file replay safe; whole invalid batch rolled back' as result;
rollback;