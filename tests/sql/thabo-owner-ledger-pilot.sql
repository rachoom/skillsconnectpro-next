-- Isolated test transaction. No rows survive. Do not run on customer data.
begin;
do $test$
declare o uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid(); manager_id uuid:=gen_random_uuid();
 s uuid:=gen_random_uuid(); unit_a uuid:=gen_random_uuid(); unit_b uuid:=gen_random_uuid();
 tenant_a uuid:=gen_random_uuid(); tenant_b uuid:=gen_random_uuid(); test_id uuid:=gen_random_uuid(); real_id uuid:=gen_random_uuid();
 p jsonb; r jsonb; repeated jsonb; denied boolean; today date:=(now() at time zone 'Africa/Johannesburg')::date;
begin
 insert into auth.users(id,email) values(owner_id,'owner-'||owner_id||'@example.invalid'),(manager_id,'manager-'||manager_id||'@example.invalid');
 insert into public.business_organisations(id,name) values(o,'Synthetic owner ledger pilot');
 insert into public.business_memberships(organisation_id,user_id,role) values(o,owner_id,'owner'),(o,manager_id,'manager');
 insert into public.pm_workspaces(organisation_id,slug,display_name) values(o,'test-'||o,'Synthetic ledger workspace');
 insert into public.business_sites(id,organisation_id,name) values(s,o,'Synthetic property');
 insert into public.pm_units(id,organisation_id,site_id,name) values(unit_a,o,s,'Test unit'),(unit_b,o,s,'Other unit');
 insert into public.pm_tenants(id,organisation_id,name,status) values(tenant_a,o,'Thabo Test Tenant','active'),(tenant_b,o,'Synthetic ordinary tenant','active');
 insert into public.pm_tenancies(id,organisation_id,unit_id,tenant_id,starts_on,rent_cents) values(test_id,o,unit_a,tenant_a,today,500000),(real_id,o,unit_b,tenant_b,today,400000);
 insert into public.pm_thabo_rent_pilot_grants(organisation_id,actor_id,test_tenancy_id,test_tenant_name,expires_at,enabled)
 values(o,owner_id,test_id,'Thabo Test Tenant',now()+interval '1 day',true),
       (o,manager_id,test_id,'Thabo Test Tenant',now()+interval '1 day',true);
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 if public.pm_thabo_owner_ledger_enabled(o) then raise exception 'default must be denied';end if;
 denied:=false;begin perform public.pm_thabo_prepare_rent(o,real_id,400000,0);exception when others then if sqlerrm not like '%designated test tenant%' then raise;end if;denied:=true;end;
 if not denied then raise exception 'ungranted owner prepared real record';end if;
 update public.pm_thabo_rent_pilot_grants set owner_ledger_enabled=true where organisation_id=o and actor_id=owner_id;
 if not public.pm_thabo_owner_ledger_enabled(o) then raise exception 'owner grant missing';end if;
 p:=public.pm_thabo_prepare_rent(o,real_id,400000,50000);
 if (p->>'balanceAfter')::bigint<>350000 or exists(select 1 from public.pm_ledger where organisation_id=o) then raise exception 'invalid preview or pre-confirmation write';end if;
 r:=public.pm_thabo_finish_rent(o,(p->>'id')::uuid,true);
 repeated:=public.pm_thabo_finish_rent(o,(p->>'id')::uuid,true);
 if r->>'status'<>'recorded' or (r->>'balanceAfter')::bigint<>350000 or repeated->>'replayed'<>'true' or (select count(*) from public.pm_ledger where organisation_id=o)<>2 then raise exception 'save or replay mismatch';end if;
 denied:=false;begin perform public.pm_thabo_prepare_rent(o,real_id,0,50000);exception when others then if sqlerrm not like 'A matching receipt%' then raise;end if;denied:=true;end;
 if not denied then raise exception 'duplicate receipt accepted';end if;
 p:=public.pm_thabo_prepare_rent(o,real_id,0,12345);
 update public.pm_thabo_rent_pilot_grants set owner_ledger_enabled=false where organisation_id=o and actor_id=owner_id;
 denied:=false;begin perform public.pm_thabo_finish_rent(o,(p->>'id')::uuid,true);exception when others then denied:=true;end;
 if not denied then raise exception 'revoked grant confirmed';end if;
 update public.pm_thabo_rent_pilot_grants set owner_ledger_enabled=true where organisation_id=o and actor_id=owner_id;
 if (public.pm_thabo_finish_rent(o,(p->>'id')::uuid,false)->>'status')<>'cancelled' then raise exception 'cancel failed';end if;
 denied:=false;begin perform public.pm_thabo_finish_rent(o,(p->>'id')::uuid,true);exception when others then denied:=true;end;
 if not denied then raise exception 'cancelled preview confirmed';end if;
 p:=public.pm_thabo_prepare_rent(o,real_id,0,20000);
 update public.business_memberships set role='manager' where organisation_id=o and user_id=owner_id;
 denied:=false;begin perform public.pm_thabo_finish_rent(o,(p->>'id')::uuid,true);exception when others then denied:=true;end;
 if not denied then raise exception 'downgraded owner confirmed';end if;
 perform set_config('request.jwt.claim.sub',manager_id::text,true);
 update public.pm_thabo_rent_pilot_grants set owner_ledger_enabled=true where organisation_id=o and actor_id=manager_id;
 if public.pm_thabo_owner_ledger_enabled(o) then raise exception 'manager real grant allowed';end if;
 denied:=false;begin perform public.pm_thabo_prepare_rent(o,real_id,0,22222);exception when others then denied:=true;end;
 if not denied then raise exception 'manager prepared real record';end if;
 if (select count(*) from public.pm_ledger where organisation_id=o)<>2 then raise exception 'unexpected persisted rows';end if;
 if has_function_privilege('anon','public.pm_thabo_prepare_rent(uuid,uuid,bigint,bigint)','EXECUTE') or has_function_privilege('authenticated','public.pm_thabo_prepare_rent_internal(uuid,uuid,bigint,bigint)','EXECUTE') or has_function_privilege('authenticated','public.pm_thabo_check_ledger_target(uuid,uuid,text)','EXECUTE') or has_table_privilege('authenticated','public.pm_thabo_rent_pilot_grants','UPDATE') then raise exception 'direct privileges too broad';end if;
end $test$;
select 'PASS: owner grant default deny, real ledger preview, confirmed rent and receipt, replay, duplicate, cancel, revocation, role downgrade and privileges' as checks;
rollback;
