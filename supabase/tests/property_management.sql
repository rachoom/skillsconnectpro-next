-- Isolated acceptance tests. Every fictional record is rolled back.
begin;
select set_config('pm.owner',gen_random_uuid()::text,true),set_config('pm.other',gen_random_uuid()::text,true),set_config('pm.tenant',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at)values(current_setting('pm.owner')::uuid,'pm-'||current_setting('pm.owner')||'@example.invalid',now()),(current_setting('pm.other')::uuid,'pm-'||current_setting('pm.other')||'@example.invalid',now()),(current_setting('pm.tenant')::uuid,'pm-'||current_setting('pm.tenant')||'@example.invalid',now());
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
select set_config('pm.org',public.business_create('Rollback Property Company','Property management')::text,true);
select public.pm_mutate(current_setting('pm.org')::uuid,'activate','{}');
select set_config('pm.site',(public.pm_mutate(current_setting('pm.org')::uuid,'site','{"name":"Test Court"}')->>'id'),true);
select set_config('pm.unit',(public.pm_mutate(current_setting('pm.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('pm.site'),'name','Unit 1','rentCents',500000))->>'id'),true);
select set_config('pm.person',(public.pm_mutate(current_setting('pm.org')::uuid,'tenant','{"name":"Fictional Tenant","notes":"Private landlord note"}')->>'id'),true);
select set_config('pm.lease',(public.pm_mutate(current_setting('pm.org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('pm.unit'),'tenantId',current_setting('pm.person'),'startsOn','2026-12-01','rentCents',500000,'dueDay',1))->>'id'),true);
select public.pm_mutate(current_setting('pm.org')::uuid,'monthly_rent','{"month":"2026-12-01","confirm":true}');
select public.pm_mutate(current_setting('pm.org')::uuid,'monthly_rent','{"month":"2026-12-01","confirm":true}');
do $$ begin
 if (select count(*) from public.pm_ledger where organisation_id=current_setting('pm.org')::uuid)<>1 then raise exception 'Duplicate monthly rent';end if;
 begin perform public.pm_mutate(current_setting('pm.org')::uuid,'ledger',jsonb_build_object('tenancyId',current_setting('pm.lease'),'kind','payment','amountCents',200000,'date','2026-12-04','description','Partial rent','key','no-confirm'));raise exception 'TEST FAILED missing confirmation';exception when others then if sqlerrm like 'TEST FAILED%'then raise;end if;end;
 begin perform public.pm_mutate(current_setting('pm.org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('pm.unit'),'tenantId',current_setting('pm.person'),'startsOn','2026-12-10','rentCents',500000,'dueDay',1));raise exception 'TEST FAILED overlapping tenancy';exception when others then if sqlerrm like 'TEST FAILED%'then raise;end if;end;
end $$;
select public.pm_mutate(current_setting('pm.org')::uuid,'ledger',jsonb_build_object('tenancyId',current_setting('pm.lease'),'kind','payment','amountCents',200000,'date','2026-12-04','description','Partial rent','key','payment-one','confirm',true));
select public.pm_mutate(current_setting('pm.org')::uuid,'ledger',jsonb_build_object('tenancyId',current_setting('pm.lease'),'kind','payment','amountCents',200000,'date','2026-12-04','description','Partial rent','key','payment-one','confirm',true));
do $$ begin if(select sum(amount_cents) from public.pm_ledger where organisation_id=current_setting('pm.org')::uuid)<>300000 then raise exception 'Partial payment or duplicate protection';end if;end $$;
select set_config('pm.meter',(public.pm_mutate(current_setting('pm.org')::uuid,'meter',jsonb_build_object('unitId',current_setting('pm.unit'),'name','Water','kind','water','tariffCents',2500,'fixedCents',0,'initial',125,'date','2026-12-01','confirm',true))->>'id'),true);
select set_config('pm.reading',(public.pm_mutate(current_setting('pm.org')::uuid,'reading',jsonb_build_object('meterId',current_setting('pm.meter'),'tenancyId',current_setting('pm.lease'),'current',132,'date','2026-12-15','confirm',true))->>'id'),true);
do $$ begin if(select amount_cents from public.pm_readings where id=current_setting('pm.reading')::uuid)<>17500 then raise exception 'Utility calculation';end if;
 begin perform public.pm_mutate(current_setting('pm.org')::uuid,'reading',jsonb_build_object('meterId',current_setting('pm.meter'),'tenancyId',current_setting('pm.lease'),'current',100,'date','2026-12-16','confirm',true));raise exception 'TEST FAILED negative consumption';exception when others then if sqlerrm like 'TEST FAILED%'then raise;end if;end;
end $$;
select public.pm_mutate(current_setting('pm.org')::uuid,'post_reading',jsonb_build_object('id',current_setting('pm.reading'),'confirm',true));
select public.pm_mutate(current_setting('pm.org')::uuid,'maintenance',jsonb_build_object('unitId',current_setting('pm.unit'),'tenancyId',current_setting('pm.lease'),'title','Test plumbing','description','Fictional leak for rollback test','priority','urgent','coordination','assisted'));

select public.pm_import(current_setting('pm.org')::uuid,repeat('a',64),'[{"property":"Imported Court","unit":"Flat 1","rentCents":400000,"tenant":"Other Tenant","start":"2026-12-01"}]');
select public.pm_import(current_setting('pm.org')::uuid,repeat('a',64),'[{"property":"Imported Court","unit":"Flat 1","rentCents":400000,"tenant":"Other Tenant","start":"2026-12-01"}]');
do $$begin
 if(select count(*) from public.pm_units where organisation_id=current_setting('pm.org')::uuid and name='Flat 1')<>1 then raise exception 'Duplicate import';end if;
 begin perform public.pm_mutate(current_setting('pm.org')::uuid,'post_reading',jsonb_build_object('id',current_setting('pm.reading'),'confirm',true));raise exception 'TEST FAILED duplicate utility bill';exception when others then if sqlerrm like 'TEST FAILED%'then raise;end if;end;
 begin perform public.pm_mutate(current_setting('pm.org')::uuid,'ledger',jsonb_build_object('tenancyId',current_setting('pm.lease'),'kind','deposit_refund','amountCents',1,'date','2026-12-04','description','Invalid refund','key','refund','confirm',true));raise exception 'TEST FAILED excessive refund';exception when others then if sqlerrm like 'TEST FAILED%'then raise;end if;end;
end $$;
reset role;
update public.pm_workspaces set modules=array_remove(modules,'rent') where organisation_id=current_setting('pm.org')::uuid;
set local role authenticated;
do $$begin
 if exists(select 1 from public.pm_ledger where organisation_id=current_setting('pm.org')::uuid)then raise exception 'Disabled rental module leaked ledger';end if;
 begin perform public.pm_mutate(current_setting('pm.org')::uuid,'monthly_rent','{"month":"2026-12-01","confirm":true}');raise exception 'TEST FAILED inactive module write';exception when others then if sqlerrm like 'TEST FAILED%'then raise;end if;end;
end $$;
reset role;
update public.pm_workspaces set modules=array_append(modules,'rent') where organisation_id=current_setting('pm.org')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('pm.other'),true);
do $$begin
 if exists(select 1 from public.pm_units) or exists(select 1 from public.pm_ledger) then raise exception 'Cross-company access';end if;
 begin perform public.pm_mutate(current_setting('pm.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('pm.site'),'name','Attack'));raise exception 'TEST FAILED cross-company write';exception when others then if sqlerrm like 'TEST FAILED%'then raise;end if;end;
end $$;
reset role;
insert into public.business_memberships values(current_setting('pm.org')::uuid,current_setting('pm.other')::uuid,'viewer',now());
update public.pm_workspaces set modules=array_append(modules,'tenant_portal') where organisation_id=current_setting('pm.org')::uuid;
update public.pm_tenants set user_id=current_setting('pm.tenant')::uuid where id=current_setting('pm.person')::uuid;
set local role authenticated;
do $$begin
 begin perform public.pm_mutate(current_setting('pm.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('pm.site'),'name','Viewer attack'));raise exception 'TEST FAILED viewer write';exception when others then if sqlerrm like 'TEST FAILED%'then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('pm.tenant'),true);
do $$declare snapshot jsonb;begin
 snapshot:=public.pm_tenant_snapshot(current_setting('pm.org')::uuid);
 if jsonb_array_length(snapshot->'requests')<>1 or (snapshot->'requests')::text like '%invoice_cost%' then raise exception 'Tenant maintenance snapshot boundary';end if;
 if jsonb_array_length(snapshot->'tenancies')<>1 or snapshot::text like '%Private landlord note%'then raise exception 'Tenant isolation';end if;
 if exists(select 1 from public.pm_tenants) or exists(select 1 from public.pm_workspaces)then raise exception 'Management records leaked to tenant';end if;
 begin perform public.pm_mutate(current_setting('pm.org')::uuid,'expense','{"confirm":true}');raise exception 'TEST FAILED tenant financial write';exception when others then if sqlerrm like 'TEST FAILED%'then raise;end if;end;
end $$;
reset role;
do $$begin if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'pm_%' and has_function_privilege('anon',p.oid,'EXECUTE'))then raise exception 'Anonymous privileged access';end if;end $$;
select 'Property security, rent, import and utilities acceptance checks passed' as result;
rollback;
