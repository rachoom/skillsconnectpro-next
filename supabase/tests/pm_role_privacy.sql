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

reset role;
select set_config('qa.manager',gen_random_uuid()::text,true),set_config('qa.finance',gen_random_uuid()::text,true),set_config('qa.viewer',gen_random_uuid()::text,true),set_config('qa.tenantuser',gen_random_uuid()::text,true),set_config('qa.outsider',gen_random_uuid()::text,true),set_config('qa.tenant2user',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at) select val::uuid,'pm-privacy-'||val||'@example.invalid',now() from unnest(array[current_setting('qa.manager'),current_setting('qa.finance'),current_setting('qa.viewer'),current_setting('qa.tenantuser'),current_setting('qa.outsider'),current_setting('qa.tenant2user')]) val;
insert into public.business_memberships(organisation_id,user_id,role) values(current_setting('qa.org')::uuid,current_setting('qa.manager')::uuid,'manager'),(current_setting('qa.org')::uuid,current_setting('qa.finance')::uuid,'finance'),(current_setting('qa.org')::uuid,current_setting('qa.viewer')::uuid,'viewer');
update public.pm_workspaces set modules=array(select distinct unnest(modules||array['tenant_portal','documents','rent','expenses','utilities'])) where organisation_id=current_setting('qa.org')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
select set_config('qa.u2',(public.pm_mutate(current_setting('qa.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','QA Flat B','rentCents',100000))->>'id'),true);
select set_config('qa.t2',(public.pm_mutate(current_setting('qa.org')::uuid,'tenant','{"name":"QA Other Tenant","notes":"PRIVATE QA NOTE"}')->>'id'),true);
select set_config('qa.l2',(public.pm_mutate(current_setting('qa.org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('qa.u2'),'tenantId',current_setting('qa.t2'),'startsOn','2026-01-01','rentCents',100000,'dueDay',1))->>'id'),true);
select public.pm_mutate(current_setting('qa.org')::uuid,'portal_link',jsonb_build_object('tenantId',current_setting('qa.tenant'),'email','pm-privacy-'||current_setting('qa.tenantuser')||'@example.invalid','confirm',true));
select public.pm_mutate(current_setting('qa.org')::uuid,'portal_link',jsonb_build_object('tenantId',current_setting('qa.t2'),'email','pm-privacy-'||current_setting('qa.tenant2user')||'@example.invalid','confirm',true));
select set_config('request.jwt.claim.sub',current_setting('qa.manager'),true);
do $$ begin
 perform public.pm_mutate(current_setting('qa.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','QA Manager Unit','rentCents',100000));
 begin perform public.pm_mutate(current_setting('qa.org')::uuid,'portal_link',jsonb_build_object('tenantId',current_setting('qa.tenant'),'email','pm-privacy-'||current_setting('qa.outsider')||'@example.invalid','confirm',true));raise exception 'TEST FAILURE manager could grant tenant login';exception when others then if sqlerrm<>'Owner and tenant portal activation required' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('qa.finance'),true);
select set_config('qa.exp',(public.pm_mutate(current_setting('qa.org')::uuid,'expense',jsonb_build_object('siteId',current_setting('qa.site'),'category','QA','description','QA synthetic expense','amountCents',82550,'date','2026-12-01','key','qa-expense','confirm',true))->>'id'),true);
do $$ begin
 if not exists(select 1 from public.pm_expenses where id=current_setting('qa.exp')::uuid and amount_cents=82550 and voided_at is null) then raise exception 'Finance expense calculation failed';end if;
 perform public.pm_mutate(current_setting('qa.org')::uuid,'void_expense',jsonb_build_object('id',current_setting('qa.exp'),'confirm',true,'reason','QA correction'));
 if not exists(select 1 from public.pm_expenses where id=current_setting('qa.exp')::uuid and voided_at is not null and amount_cents=82550) then raise exception 'Expense void lost audit record';end if;
 begin perform public.pm_mutate(current_setting('qa.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','QA Finance Unit'));raise exception 'TEST FAILURE finance managed units';exception when others then if sqlerrm<>'Property manager permission required' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('qa.viewer'),true);
do $$ begin
 if not exists(select 1 from public.pm_units where id=current_setting('qa.unit')::uuid) then raise exception 'Viewer cannot read';end if;
 begin perform public.pm_mutate(current_setting('qa.org')::uuid,'monthly_rent','{"month":"2026-12-01","confirm":true}');raise exception 'TEST FAILURE viewer finance action';exception when others then if sqlerrm<>'Finance permission required' then raise;end if;end;
end $$;
reset role;
insert into public.pm_documents(organisation_id,tenancy_id,label,object_path,mime_type,tenant_visible) values
(current_setting('qa.org')::uuid,current_setting('qa.lease')::uuid,'Tenant A shared QA',current_setting('qa.org')||'/'||gen_random_uuid(),'application/pdf',true),
(current_setting('qa.org')::uuid,current_setting('qa.lease')::uuid,'Tenant A private QA',current_setting('qa.org')||'/'||gen_random_uuid(),'application/pdf',false),
(current_setting('qa.org')::uuid,current_setting('qa.l2')::uuid,'Tenant B shared QA',current_setting('qa.org')||'/'||gen_random_uuid(),'application/pdf',true);
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.tenantuser'),true);
do $$ declare snap jsonb;begin
 snap:=public.pm_tenant_snapshot(current_setting('qa.org')::uuid);
 if jsonb_array_length(snap->'documents')<>1 or snap::text not like '%Tenant A shared QA%' or snap::text like '%Tenant B shared QA%' or jsonb_array_length(snap->'tenancies')<>1 or snap::text like '%PRIVATE QA NOTE%' then raise exception 'Tenant snapshot data leak';end if;
 if (select count(*) from public.pm_documents where organisation_id=current_setting('qa.org')::uuid)<>1 then raise exception 'Direct document metadata leak';end if;
 if exists(select 1 from public.pm_expenses where organisation_id=current_setting('qa.org')::uuid) then raise exception 'Tenant saw property expenses';end if;
end $$;
select set_config('request.jwt.claim.sub',current_setting('qa.tenant2user'),true);
do $$ declare snap jsonb;begin
 snap:=public.pm_tenant_snapshot(current_setting('qa.org')::uuid);
 if jsonb_array_length(snap->'tenancies')<>1 or (snap->'documents')::text not like '%Tenant B shared QA%' or snap::text like '%Tenant A shared QA%' or jsonb_array_length(snap->'documents')<>1 then raise exception 'Tenant B scope incorrect';end if;
end $$;
select set_config('request.jwt.claim.sub',current_setting('qa.outsider'),true);
do $$ begin
 if exists(select 1 from public.pm_documents where organisation_id=current_setting('qa.org')::uuid) or exists(select 1 from public.pm_units where organisation_id=current_setting('qa.org')::uuid) then raise exception 'Outsider access';end if;
 begin perform public.pm_tenant_snapshot(current_setting('qa.org')::uuid);raise exception 'TEST FAILURE outsider snapshot';exception when others then if sqlerrm<>'Tenant portal unavailable' then raise;end if;end;
end $$;
select 'PASS: manager, finance, viewer and owner privileges; expense amount and void; tenant A/B shared and private document metadata; outsider denied' as result;
rollback;