-- Occupancy regression tests. All data is fictional and rolled back.
begin;
select set_config('test.pm_occ_owner',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at) values(current_setting('test.pm_occ_owner')::uuid,'occupancy-'||current_setting('test.pm_occ_owner')||'@example.invalid',now());
select set_config('request.jwt.claim.sub',current_setting('test.pm_occ_owner'),true);
select set_config('test.pm_occ_org',public.business_create('Unit occupancy regression','Property management')::text,true);
select public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'activate','{}'::jsonb);
select set_config('test.pm_occ_site',(public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'site','{"name":"Sample Flats"}'::jsonb)->>'id'),true);
select set_config('test.pm_occ_unit',(public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'unit',jsonb_build_object('siteId',current_setting('test.pm_occ_site'),'name','Flat 1','rentCents',750000,'occupancyStatus','occupied'))->>'id'),true);
do $$
begin
 if (select occupancy_status from public.pm_units where id=current_setting('test.pm_occ_unit')::uuid)<>'occupied' then raise exception 'New occupied unit not saved'; end if;
end $$;
select public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'set_unit_occupancy',jsonb_build_object('unitId',current_setting('test.pm_occ_unit'),'occupancyStatus','vacant'));
do $$
begin
 if (select occupancy_status from public.pm_units where id=current_setting('test.pm_occ_unit')::uuid)<>'vacant' then raise exception 'Existing unit not changed to vacant'; end if;
end $$;
select public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'set_unit_occupancy',jsonb_build_object('unitId',current_setting('test.pm_occ_unit'),'occupancyStatus','occupied'));
select set_config('test.pm_occ_tenant',(public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'tenant','{"name":"Test Person"}'::jsonb)->>'id'),true);
select public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('test.pm_occ_unit'),'tenantId',current_setting('test.pm_occ_tenant'),'startsOn',(current_date-1)::text,'rentCents',700000,'dueDay',1));
do $$
begin
 if (select occupancy_status from public.pm_units where id=current_setting('test.pm_occ_unit')::uuid)<>'vacant' then raise exception 'Manual flag must yield to active tenancy';end if;
 begin
  perform public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'set_unit_occupancy',jsonb_build_object('unitId',current_setting('test.pm_occ_unit'),'occupancyStatus','vacant'));
  raise exception 'TEST FAILED: active tenancy marked vacant';
 exception when others then if sqlerrm like 'TEST FAILED%' then raise;end if;
 end;
 begin
  perform public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'set_unit_occupancy',jsonb_build_object('unitId',current_setting('test.pm_occ_unit'),'occupancyStatus','unknown'));
  raise exception 'TEST FAILED: unsupported occupancy';
 exception when others then if sqlerrm like 'TEST FAILED%' then raise;end if;
 end;
end $$;
select public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'end_tenancy',jsonb_build_object('id',(select id from public.pm_tenancies where unit_id=current_setting('test.pm_occ_unit')::uuid limit 1),'endsOn',(current_date-1)::text));
select public.pm_mutate(current_setting('test.pm_occ_org')::uuid,'set_unit_occupancy',jsonb_build_object('unitId',current_setting('test.pm_occ_unit'),'occupancyStatus','vacant'));
do $
begin
 if exists(select 1 from public.pm_tenancies where unit_id=current_setting('test.pm_occ_unit')::uuid and starts_on<=current_date and (ends_on is null or ends_on>=current_date)) then raise exception 'Tenancy did not end';end if;
 if (select occupancy_status from public.pm_units where id=current_setting('test.pm_occ_unit')::uuid)<>'vacant' then raise exception 'Unit should return to vacant';end if;
end $$;
rollback;
