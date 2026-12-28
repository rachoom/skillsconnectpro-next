-- Run only against the isolated staging database. All synthetic data is rolled back.
begin;
do $test$
declare o uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); other_actor uuid:=gen_random_uuid(); s uuid:=gen_random_uuid();
 unit_id uuid:=gen_random_uuid(); tenant_id uuid:=gen_random_uuid(); tenancy_id uuid:=gen_random_uuid();
 a text; p jsonb; r jsonb; replay jsonb; dupe jsonb; v jsonb; denied boolean; before_count int;
begin
 insert into auth.users(id,email) values(u,'synthetic-thabo-'||u||'@example.invalid'),(other_actor,'synthetic-thabo-'||other_actor||'@example.invalid');
 insert into public.business_organisations(id,name) values(o,'Synthetic Thabo operations transaction');
 insert into public.business_memberships(organisation_id,user_id,role) values(o,u,'owner'),(o,other_actor,'viewer');
 insert into public.pm_workspaces(organisation_id,slug,display_name) values(o,'test-'||o,'Synthetic test workspace');
 insert into public.business_sites(id,organisation_id,name) values(s,o,'Synthetic test property');
 insert into public.pm_units(id,organisation_id,site_id,name) values(unit_id,o,s,'Synthetic test unit');
 insert into public.pm_tenants(id,organisation_id,name,status) values(tenant_id,o,'Thabo Test Tenant','active');
 insert into public.pm_tenancies(id,organisation_id,unit_id,tenant_id,starts_on,rent_cents) values(tenancy_id,o,unit_id,tenant_id,current_date,500000);
 insert into public.pm_thabo_rent_pilot_grants(organisation_id,actor_id,test_tenancy_id,test_tenant_name,expires_at,enabled) values(o,u,tenancy_id,'Thabo Test Tenant',now()+interval '1 day',true);
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if (public.pm_thabo_statement_target(o,tenancy_id)->>'tenancyId')::uuid <> tenancy_id then raise exception 'statement mismatch'; end if;
 foreach a in array array['maintenance','tenant','unit','expense'] loop
  v:=jsonb_build_object('label','Thabo Test Demo '||a);
  if a in ('unit','expense') then v:=v||jsonb_build_object('amountCents',12500); end if;
  p:=public.pm_thabo_prepare_operation(o,tenancy_id,a,v);
  if p->>'action'<>a then raise exception 'preview mismatch'; end if;
  if exists(select 1 from public.pm_audit where organisation_id=o and action=a) then raise exception 'prepare wrote audit/business data';end if;
  r:=public.pm_thabo_finish_operation(o,(p->>'id')::uuid,true);
  if r->>'status'<>'recorded' then raise exception 'record failed'; end if;
  replay:=public.pm_thabo_finish_operation(o,(p->>'id')::uuid,true);
  if replay->>'id'<>r->>'id' or replay->>'replayed'<>'true' then raise exception 'replay failed';end if;
  if (select count(*) from public.pm_audit where organisation_id=o and action=a)<>1 then raise exception 'duplicate write'; end if;
  dupe:=public.pm_thabo_prepare_operation(o,tenancy_id,a,v);
  denied:=false;
  begin perform public.pm_thabo_finish_operation(o,(dupe->>'id')::uuid,true);exception when others then if sqlerrm not like 'Matching test record%' then raise;end if;denied:=true;end;
  if not denied then raise exception 'duplicate accepted';end if;
  if (public.pm_thabo_finish_operation(o,(dupe->>'id')::uuid,false)->>'status')<>'cancelled' then raise exception 'cancel failed';end if;
  if (public.pm_thabo_finish_operation(o,(dupe->>'id')::uuid,true)->>'status')<>'cancelled' then raise exception 'cancelled operation executed';end if;
 end loop;
 denied:=false;begin perform public.pm_thabo_prepare_operation(o,gen_random_uuid(),'unit','{"label":"Thabo Test Other","amountCents":0}');exception when others then denied:=true;end;
 if not denied then raise exception 'wrong tenancy accepted';end if;
 denied:=false;begin perform public.pm_thabo_prepare_operation(o,tenancy_id,'tenant','{"label":"Actual customer"}');exception when others then denied:=true;end;
 if not denied then raise exception 'unlabelled record accepted';end if;
 perform set_config('request.jwt.claim.sub',other_actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',other_actor,'role','authenticated')::text,true);
 denied:=false;begin perform public.pm_thabo_prepare_operation(o,tenancy_id,'tenant','{"label":"Thabo Test Viewer"}');exception when others then denied:=true;end;
 if not denied then raise exception 'viewer accepted';end if;
 if has_table_privilege('authenticated','public.pm_thabo_operations','SELECT') or has_table_privilege('authenticated','public.pm_thabo_operations','INSERT') or has_function_privilege('anon','public.pm_thabo_finish_operation(uuid,uuid,boolean)','EXECUTE') then raise exception 'direct privileges too broad';end if;
end $test$;
select 'PASS: four persisted actions, replay, duplicate, cancellation, statement, scope/role/grants; rolled back' as checks;
rollback;
