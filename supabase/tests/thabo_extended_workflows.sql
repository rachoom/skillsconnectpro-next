-- Run in isolated staging only. Fixtures and all ledger writes roll back.
begin;
select set_config('qa.owner',gen_random_uuid()::text,true),set_config('qa.viewer',gen_random_uuid()::text,true),set_config('qa.other',gen_random_uuid()::text,true),set_config('qa.unlisted',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at)
select id::uuid,'thabo-qa-'||id||'@example.invalid',now() from unnest(array[current_setting('qa.owner'),current_setting('qa.viewer'),current_setting('qa.other'),current_setting('qa.unlisted')]) id;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
select set_config('qa.org',public.business_create('Thabo QA Rollback','Property management')::text,true);
select public.pm_mutate(current_setting('qa.org')::uuid,'activate','{}');
select set_config('qa.site',(public.pm_mutate(current_setting('qa.org')::uuid,'site','{"name":"QA Court"}')->>'id'),true);
select set_config('qa.unit',(public.pm_mutate(current_setting('qa.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('qa.site'),'name','QA Unit 1','rentCents',500000))->>'id'),true);
select set_config('qa.tenant',(public.pm_mutate(current_setting('qa.org')::uuid,'tenant','{"name":"Fictional QA Tenant"}')->>'id'),true);
select set_config('qa.lease',(public.pm_mutate(current_setting('qa.org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('qa.unit'),'tenantId',current_setting('qa.tenant'),'startsOn',(now() at time zone 'Africa/Johannesburg')::date-50,'rentCents',500000,'dueDay',1))->>'id'),true);
reset role;
insert into public.business_memberships(organisation_id,user_id,role) values(current_setting('qa.org')::uuid,current_setting('qa.viewer')::uuid,'viewer'),(current_setting('qa.org')::uuid,current_setting('qa.other')::uuid,'finance'),(current_setting('qa.org')::uuid,current_setting('qa.unlisted')::uuid,'finance');
insert into public.pm_thabo_rent_pilot_grants(organisation_id,actor_id,test_tenant_name,expires_at,enabled) values (current_setting('qa.org')::uuid,current_setting('qa.owner')::uuid,'Fictional QA Tenant',now()+interval '1 day',true),(current_setting('qa.org')::uuid,current_setting('qa.other')::uuid,'Fictional QA Tenant',now()+interval '1 day',true);
update public.pm_thabo_rent_pilot_grants set test_tenancy_id=current_setting('qa.lease')::uuid where organisation_id=current_setting('qa.org')::uuid;

insert into public.business_contractors(id,organisation_id,display_name,trade,contact_phone) values
 ('10000000-0000-4000-8000-000000000001',current_setting('qa.org')::uuid,'Synthetic Alpha','Electrician','0100001001'),
 ('10000000-0000-4000-8000-000000000002',current_setting('qa.org')::uuid,'Synthetic Beta','Electrician','0100001002'),
 ('10000000-0000-4000-8000-000000000004',current_setting('qa.org')::uuid,'Synthetic Gamma','Painter','0100001003');
update public.pm_tenants set user_id=current_setting('qa.viewer')::uuid,email=(select email from auth.users where id=current_setting('qa.viewer')::uuid) where id=current_setting('qa.tenant')::uuid;
insert into public.business_requests(id,organisation_id,site_id,title,description,assigned_contractor_id,created_by) values
 ('10000000-0000-4000-8000-000000000003',current_setting('qa.org')::uuid,current_setting('qa.site')::uuid,'Broken synthetic latch','Synthetic repair details','10000000-0000-4000-8000-000000000001',current_setting('qa.owner')::uuid);
set local role authenticated;
do $$declare o uuid:=current_setting('qa.org')::uuid;begin
 if has_table_privilege('authenticated','public.pm_thabo_outbox','SELECT') or has_function_privilege('authenticated','public.pm_thabo_claim_outbox(uuid,uuid,uuid)','EXECUTE') or has_function_privilege('anon','public.pm_thabo_prepare_extended(uuid,text,jsonb)','EXECUTE') then raise exception 'unsafe workflow privileges';end if;
 begin perform public.pm_thabo_prepare_extended(o,'ext_consent','{"contractorId":"10000000-0000-4000-8000-000000000001","allowed":true}');raise exception 'default scope inherited';exception when raise_exception then if sqlerrm not like 'This workflow is not enabled%' then raise;end if;end;
end$$;
reset role;
update public.pm_thabo_rent_pilot_grants set owner_ledger_enabled=true,financial_real_enabled=true,extended_action_scopes=array['ext_consent','ext_availability','ext_quote_request','ext_booking','ext_cancellation','ext_statement','ext_tariff','ext_invoice_offset','ext_invite'] where organisation_id=current_setting('qa.org')::uuid and actor_id=current_setting('qa.owner')::uuid;
-- Synthetic historical observations only; never backfill in application.
update public.pm_occupancy_coverage set starts_at='2026-10-01T00:00:00+02' where organisation_id=current_setting('qa.org')::uuid;
insert into public.pm_occupancy_observations(organisation_id,unit_id,site_name,unit_name,status,observed_at) values
 (current_setting('qa.org')::uuid,current_setting('qa.unit')::uuid,'QA Court','QA Unit 1','vacant','2026-10-25T00:00:00+02'),
 (current_setting('qa.org')::uuid,current_setting('qa.unit')::uuid,'QA Court','QA Unit 1','occupied','2026-11-15T00:00:00+02');
set local role authenticated;
do $$
declare o uuid:=current_setting('qa.org')::uuid;t uuid:=current_setting('qa.lease')::uuid;site uuid:=current_setting('qa.site')::uuid;
 a uuid:='10000000-0000-4000-8000-000000000001';b uuid:='10000000-0000-4000-8000-000000000002';j uuid:='10000000-0000-4000-8000-000000000003';
 c uuid:='10000000-0000-4000-8000-000000000004';d date:=(now() at time zone 'Africa/Johannesburg')::date;v jsonb;q jsonb;r jsonb;booking uuid;meter uuid;reading uuid;l1 uuid;l2 uuid;
begin
 v:=public.pm_thabo_historical_vacancy(o,'2026-11-01');if v->>'status'<>'ok' or jsonb_array_length(v->'rows')<>1 then raise exception 'historical vacancy mismatch %',v;end if;
 v:=public.pm_thabo_historical_vacancy(o,'2026-09-01');if v->>'status'<>'coverage_missing' then raise exception 'missing history fabricated';end if;
 v:=public.pm_thabo_available_contractors(o,site,'Electrician',d+1,3);if jsonb_array_length(v->'rows')<>0 then raise exception 'directory inferred available';end if;
 begin perform public.pm_thabo_prepare_extended(o,'ext_quote_request',jsonb_build_object('requestId',j,'contractorIds',array[a]));raise exception 'no consent accepted';exception when raise_exception then if sqlerrm not like 'Recorded WhatsApp consent%' then raise;end if;end;
 v:=public.pm_thabo_prepare_extended(o,'ext_consent',jsonb_build_object('contractorId',a,'allowed',true));perform public.pm_thabo_finish_extended(o,(v->>'id')::uuid,false);
 begin perform public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);raise exception 'cancelled confirmed';exception when raise_exception then if sqlerrm not like 'Workflow preview expired%' then raise;end if;end;
 v:=public.pm_thabo_prepare_extended(o,'ext_consent',jsonb_build_object('contractorId',a,'allowed',true));perform public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);
 v:=public.pm_thabo_prepare_extended(o,'ext_consent',jsonb_build_object('contractorId',b,'allowed',true));perform public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);
 v:=public.pm_thabo_prepare_extended(o,'ext_consent',jsonb_build_object('contractorId',c,'allowed',true));perform public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);
 v:=public.pm_thabo_prepare_extended(o,'ext_availability',jsonb_build_object('contractorId',a,'siteId',site,'day',d+1,'allowed',true));perform public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);
 v:=public.pm_thabo_available_contractors(o,site,'Electrician',d+1,3);if jsonb_array_length(v->'rows')<>1 or v->'rows'->0->>'id'<>a::text then raise exception 'verified availability missing';end if;
 v:=public.pm_thabo_prepare_extended(o,'ext_quote_request',jsonb_build_object('requestId',j,'contractorIds',array[a]));
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 begin perform public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);raise exception 'wrong actor accepted';exception when raise_exception then if sqlerrm<>'Workflow unavailable' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 r:=public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);if (r->>'outboxCount')::int<>1 then raise exception 'quote outbox missing';end if;
 perform set_config('qa.quote_proposal',v->>'id',true);
 r:=public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);if r->>'replayed'<>'true' then raise exception 'replay wrong';end if;
 v:=public.pm_thabo_prepare_extended(o,'ext_invite',jsonb_build_object('requestId',j,'contractorIds',array[b,c]));r:=public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);if (r->>'outboxCount')::int<>2 then raise exception 'invites missing';end if;perform set_config('qa.invite_proposal',v->>'id',true);
 v:=public.pm_thabo_prepare_extended(o,'ext_booking',jsonb_build_object('requestId',j,'contractorIds',array[a],'day',d+1));r:=public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);booking:=(r->>'id')::uuid;
 perform set_config('qa.booking_proposal',v->>'id',true);
 if not exists(select 1 from public.business_bookings where id=booking and status='pending' and delivery_status='failed' and response_token_hash is not null) then raise exception 'booking not pending';end if;
 v:=public.pm_thabo_available_contractors(o,site,'Electrician',d+1,3);if jsonb_array_length(v->'rows')<>0 then raise exception 'conflicting booking ignored';end if;
 v:=public.pm_thabo_prepare_extended(o,'ext_cancellation',jsonb_build_object('requestId',j,'bookingId',booking));r:=public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);
 if not exists(select 1 from public.business_bookings where id=booking and status='cancelled' and response_token_hash is null) then raise exception 'cancellation not recorded';end if;
 -- tariff must preserve existing reading amount; no retroactive invoice edit
 meter:=(public.pm_mutate(o,'meter',jsonb_build_object('unitId',current_setting('qa.unit'),'name','Synthetic water','kind','water','tariffCents',3745,'fixedCents',100,'initial',80,'date',d-10,'confirm',true))->>'id')::uuid;
 begin perform public.pm_thabo_prepare_extended(o,'ext_tariff',jsonb_build_object('siteId',site,'kind','water','rateCents',4000,'day',d));raise exception 'no boundary reading accepted';exception when raise_exception then if sqlerrm not like 'Every scoped meter needs%' then raise;end if;end;
 reading:=(public.pm_mutate(o,'reading',jsonb_build_object('meterId',meter,'tenancyId',t,'current',95,'date',d,'confirm',true))->>'id')::uuid;
 v:=public.pm_thabo_prepare_extended(o,'ext_tariff',jsonb_build_object('siteId',site,'kind','water','rateCents',4000,'day',d));r:=public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);
 if not exists(select 1 from public.pm_meters where id=meter and tariff_cents=4000 and fixed_cents=100) or not exists(select 1 from public.pm_readings where id=reading and tariff_cents=3745 and amount_cents=56275) then raise exception 'tariff changed old bill';end if;
 l1:=(public.pm_mutate(o,'ledger',jsonb_build_object('tenancyId',t,'kind','deposit','amountCents',100000,'date',d,'description','Key deposit','reference','KEY1','key','qa-key','confirm',true))->>'id')::uuid;
 l2:=(public.pm_mutate(o,'ledger',jsonb_build_object('tenancyId',t,'kind','charge','amountCents',200000,'date',d,'description','Synthetic charge','reference','INV1','key','qa-invoice','confirm',true))->>'id')::uuid;
 v:=public.pm_thabo_prepare_extended(o,'ext_invoice_offset',jsonb_build_object('tenancyId',t,'depositRef','KEY1','invoiceRef','INV1','amountCents',50000));r:=public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);
 if not exists(select 1 from public.pm_ledger where id=(r->>'id')::uuid and amount_cents=-50000 and kind='deposit_allocation') then raise exception 'offset failed';end if;
 v:=public.pm_thabo_prepare_extended(o,'ext_statement',jsonb_build_object('tenancyId',t,'month',to_char(d,'YYYY-MM')));r:=public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);if (r->>'outboxCount')::int<>1 then raise exception 'statement missing';end if;
 perform set_config('qa.statement_proposal',v->>'id',true);
 v:=public.pm_thabo_prepare_extended(o,'ext_consent',jsonb_build_object('contractorId',b,'allowed',false));perform public.pm_thabo_finish_extended(o,(v->>'id')::uuid,true);
 if jsonb_array_length(public.pm_thabo_recent_outbound(o)->'rows')<>6 then raise exception 'recent outbound records missing';end if;
end$$;
reset role;
do $$declare o uuid:=current_setting('qa.org')::uuid;a uuid:=current_setting('qa.owner')::uuid;v jsonb;mid uuid;
begin
 if (select count(*) from public.pm_thabo_outbox where organisation_id=o)<>6 then raise exception 'expected six distinct messages';end if;
 if jsonb_array_length(public.pm_thabo_claim_outbox(o,a,current_setting('qa.booking_proposal')::uuid))<>0 then raise exception 'cancelled visit invitation dispatched';end if;
 v:=public.pm_thabo_claim_outbox(o,a,current_setting('qa.invite_proposal')::uuid);
 if jsonb_array_length(v)<>1 or v->0->>'recipient_id'<>'10000000-0000-4000-8000-000000000004' then raise exception 'withdrawn consent recipient dispatched';end if;
 if not public.pm_thabo_finish_delivery(o,(v->0->>'id')::uuid,'unknown',null) then raise exception 'unknown delivery not durable';end if;
 if (select count(*) from public.pm_thabo_invoice_offsets where organisation_id=o and amount_cents=50000)<>1 then raise exception 'invoice linking failed';end if;
 v:=public.pm_thabo_claim_outbox(o,a,current_setting('qa.quote_proposal')::uuid);
 if jsonb_array_length(v)<>1 then raise exception 'claim missing';end if;mid:=(v->0->>'id')::uuid;
 if jsonb_array_length(public.pm_thabo_claim_outbox(o,a,current_setting('qa.quote_proposal')::uuid))<>0 then raise exception 'duplicate claim';end if;
 if not public.pm_thabo_finish_delivery(o,mid,'submitted','synthetic-provider-id') then raise exception 'delivery save failed';end if;
 if public.pm_thabo_finish_delivery(o,mid,'submitted','duplicate') then raise exception 'duplicate delivery result';end if;
 if not exists(select 1 from public.pm_thabo_outbox where pm_thabo_outbox.id=mid and state='submitted' and provider_id='synthetic-provider-id') then raise exception 'delivery not saved';end if;
end$$;
rollback;
