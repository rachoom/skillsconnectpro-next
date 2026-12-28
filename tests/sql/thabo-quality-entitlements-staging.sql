-- Run only against an isolated database with the migration applied. Roll back fixtures.
begin;
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 o uuid:=gen_random_uuid(); other_org uuid:=gen_random_uuid(); empty_org uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email) values(a,'quality-'||a||'@example.invalid'),(b,'quality-'||b||'@example.invalid');
 insert into public.business_organisations(id,name) values(o,'Synthetic quality A'),(other_org,'Synthetic quality B'),(empty_org,'Synthetic quality C');
 insert into public.business_memberships(organisation_id,user_id,role) values(o,a,'owner'),(other_org,b,'owner'),(empty_org,a,'owner');
 insert into public.pm_ai_quality_entitlements values
 (o,'property_gold','active',now()-interval '1 day',now()+interval '1 day','synthetic'),
 (other_org,'property_executive','trial',now()-interval '1 day',now()+interval '1 day','synthetic');
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 if public.pm_thabo_ai_plan(o) is distinct from 'property_gold' then raise exception 'active plan not resolved'; end if;
 if public.pm_thabo_ai_plan(other_org) is not null then raise exception 'cross organisation access'; end if;
 if public.pm_thabo_ai_plan(empty_org) is not null then raise exception 'missing plan granted'; end if;
 update public.pm_ai_quality_entitlements set status='cancelled' where organisation_id=o;
 if public.pm_thabo_ai_plan(o) is not null then raise exception 'cancelled plan granted'; end if;
 update public.pm_ai_quality_entitlements set status='active',starts_at=now()-interval '2 days',ends_at=now()-interval '1 day' where organisation_id=o;
 if public.pm_thabo_ai_plan(o) is not null then raise exception 'expired plan granted'; end if;
 update public.pm_ai_quality_entitlements set starts_at=now()+interval '1 day',ends_at=now()+interval '2 days' where organisation_id=o;
 if public.pm_thabo_ai_plan(o) is not null then raise exception 'future plan granted'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 if public.pm_thabo_ai_plan(other_org) is distinct from 'property_executive' then raise exception 'trial not resolved'; end if;
 if public.pm_thabo_ai_plan(o) is not null then raise exception 'cross organisation access'; end if;
 if has_table_privilege('authenticated','public.pm_ai_quality_entitlements','SELECT') or
    has_table_privilege('authenticated','public.pm_ai_quality_entitlements','INSERT') or
    has_table_privilege('authenticated','public.pm_ai_quality_entitlements','UPDATE') or
    has_function_privilege('anon','public.pm_thabo_ai_plan(uuid)','EXECUTE') then raise exception 'entitlement privilege too broad'; end if;
end $test$;
select 'PASS: active, trial, missing, future, cancelled, expired, cross-organisation, privileges; rolled back' as checks;
rollback;
