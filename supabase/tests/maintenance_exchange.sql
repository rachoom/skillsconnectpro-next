-- Isolated acceptance tests. Every fictional record is rolled back.
begin;
-- The staging directory is a minimal stub. Match only the production columns used here.
-- Existing stubs receive no active status or approval. Never apply this as a migration.
alter table public.artisans add column if not exists name text,
 add column if not exists status text, add column if not exists approval_status text;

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
-- Link the fictional tenant via the same owner-authorised portal RPC.
select public.pm_mutate(current_setting('pm.org')::uuid,'settings','{"name":"Rollback Property Company","slug":"qa-rollback-court","accent":"#d4af37","modules":["property","rent","tenant_portal"]}');
select public.pm_mutate(current_setting('pm.org')::uuid,'portal_link',jsonb_build_object('tenantId',current_setting('pm.person'),'email','pm-'||current_setting('pm.tenant')||'@example.invalid','confirm',true));
select set_config('request.jwt.claim.sub',current_setting('pm.tenant'),true);
select set_config('pm.tenant_request',(public.pm_mutate(current_setting('pm.org')::uuid,'tenant_request',jsonb_build_object('tenancyId',current_setting('pm.lease'),'title','Synthetic repair','description','PRIVATE MANAGEMENT NOTE','priority','urgent'))->>'id'),true);
select set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
reset role;
insert into public.artisans(id,first_name,last_name,phone,status,approval_status) overriding system value
 values(2147483602,'QA','Plumbing','TEST-EXCHANGE','active','approved');
insert into public.account_roles(user_id,role,status,linked_artisan_id)
 values(current_setting('pm.other')::uuid,'artisan','active',2147483602);
set local role authenticated;
do $$
declare
 o uuid:=current_setting('pm.org')::uuid; r uuid; x uuid; q uuid; j uuid; doc uuid; item jsonb;
 details jsonb:='{"provider":2147483602,"scope":"Synthetic tap repair"}';
 costs jsonb:='{"materials":12550,"labour":70000,"travel":0,"terms":"Example terms"}';
begin
 r:=current_setting('pm.tenant_request')::uuid;
 perform set_config('request.jwt.claim.sub',current_setting('pm.tenant'),true);
 begin
   perform public.business_select_request_contractor(o,r,null,2147483602);
   raise exception 'Tenant assigned provider';
 exception when raise_exception then if sqlerrm<>'Permission denied' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
 perform public.business_select_request_contractor(o,r,null,2147483602);
 if not exists(select 1 from public.business_requests where id=r and preferred_marketplace_provider_id=2147483602 and tenancy_id=current_setting('pm.lease')::uuid)
   then raise exception 'Provider choice lost the tenant request';end if;
 x:=public.maintenance_exchange_action('invite',r,true,details);
 begin
   perform public.maintenance_exchange_action('invite',r,true,details);
   raise exception 'Duplicate accepted';
 exception when raise_exception then if sqlerrm<>'Quotation already requested' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',current_setting('pm.tenant'),true);
 if exists(select 1 from public.maintenance_exchange_list(r,null)) or exists(select 1 from public.maintenance_exchange_list(null,2147483602)) then raise exception 'Unrelated account saw exchange';end if;
 perform set_config('request.jwt.claim.sub',current_setting('pm.other'),true);
 select * into item from public.maintenance_exchange_list(null,2147483602);
 if item is null or item::text like '%PRIVATE MANAGEMENT NOTE%' or item->>'scope'<>'Synthetic tap repair' then raise exception 'Scope boundary';end if;
 perform public.maintenance_exchange_action('offer',x,true,costs);
 select * into item from public.maintenance_exchange_list(null,2147483602);
 doc:=(item->>'quoteId')::uuid;
 begin
   perform public.provider_business_accept_quote(2147483602,doc,null);
   raise exception 'Job accepted before approval';
 exception when raise_exception then if sqlerrm<>'Linked manager approval required' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
 select id into strict q from public.business_quotes where request_id=r and amount=825.50 and status='submitted';
 begin
   perform public.business_select_request_contractor(o,r,null,2147483602);
   raise exception 'Submitted quote reassigned';
 exception when raise_exception then if sqlerrm<>'Resolve the existing quotation before changing contractor' then raise;end if;end;
 perform public.business_decide_quote(o,q,'approved',true);

 begin
   perform public.business_set_request_status(o,r,'completed');
   raise exception 'Completed before the provider';
 exception when raise_exception then
   if sqlerrm<>'Wait for the approved provider to mark the job completed' then raise;end if;
 end;
 perform set_config('pm.request',r::text,true);
 perform set_config('pm.link',x::text,true);
 perform set_config('pm.doc',doc::text,true);
end $$;
reset role;
-- Record an externally agreed visit and test the full cancellation without delivery.
set local role authenticated;
do $$
declare r uuid:=current_setting('pm.request')::uuid; o uuid:=current_setting('pm.org')::uuid;
 doc uuid:=current_setting('pm.doc')::uuid; d date:=(now() at time zone 'Africa/Johannesburg')::date+1;
 v uuid; j uuid; item jsonb;
begin
 begin
   perform public.business_record_agreed_visit(o,r,2147483602,d,false);
   raise exception 'No explicit agreement';
 exception when raise_exception then if sqlerrm<>'Confirm the agreed date within the next year' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('pm.tenant'),true);
 begin
   perform public.business_record_agreed_visit(o,r,2147483602,d,true);
   raise exception 'Tenant recorded a visit';
 exception when raise_exception then if sqlerrm<>'Permission denied' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
 begin
   v:=public.business_record_agreed_visit(o,r,2147483602,d,true);
   begin
     perform public.business_record_agreed_visit(o,r,2147483602,d,true);
     raise exception 'Duplicate agreement';
   exception when raise_exception then if sqlerrm not like 'Already booked.%' then raise;end if;end;
   if not exists(select 1 from public.business_bookings where id=v and status='confirmed'
     and delivery_status='not_requested' and response_token_hash is null) then raise exception 'Agreement did not persist safely';end if;
   perform set_config('request.jwt.claim.sub',current_setting('pm.tenant'),true);
   item:=public.pm_tenant_snapshot(o)->'requests'->0;
   if item->'visit_days' is distinct from jsonb_build_array(d) or item::text like '%QA Plumbing%' then raise exception 'Tenant appointment';end if;
   perform set_config('request.jwt.claim.sub',current_setting('pm.other'),true);
   begin
     perform public.provider_business_accept_quote(2147483602,doc,d+1);
     raise exception 'Conflicting date accepted';
   exception when raise_exception then if sqlerrm<>'Use the confirmed visit date on the repair' then raise;end if;end;
   j:=public.provider_business_accept_quote(2147483602,doc,null);
   if not exists(select 1 from public.provider_business_jobs where id=j and scheduled_for=d) then raise exception 'Missing agreed date';end if;
   begin
     update public.provider_business_jobs set status='completed',completed_at=now() where id=j;
     raise exception 'Future job completed';
   exception when raise_exception then if sqlerrm not like 'A future visit is still confirmed.%' then raise;end if;end;
   perform set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
   begin
     perform public.business_set_request_status(o,r,'completed');
     raise exception 'Planned job completed by manager';
   exception when raise_exception then if sqlerrm<>'Wait for the approved provider to mark the job completed' then raise;end if;end;
   perform public.business_set_request_status(o,r,'cancelled');
   if not exists(select 1 from public.business_bookings where id=v and status='cancelled') then raise exception 'Visit still active';end if;
   perform set_config('request.jwt.claim.sub',current_setting('pm.other'),true);
   if not exists(select 1 from public.provider_business_jobs where id=j and status='cancelled' and scheduled_for is null) then raise exception 'Job still active';end if;
   perform set_config('request.jwt.claim.sub',current_setting('pm.tenant'),true);
   if public.pm_tenant_snapshot(o)->'requests'->0->'visit_days' is distinct from '[]'::jsonb then raise exception 'Tenant still sees cancelled visit';end if;
   raise exception 'rollback alternate path' using errcode='ZX001';
 exception when sqlstate 'ZX001' then null;end;
end $$;
reset role;
-- Exercise the service-side pending and one-use reply writes. No dispatch or HTTP.
do $$
declare r uuid:=current_setting('pm.request')::uuid; o uuid:=current_setting('pm.org')::uuid;
 today date:=(now() at time zone 'Africa/Johannesburg')::date;
 visit uuid; reply_key text:=gen_random_uuid()::text;
begin
 begin
  insert into public.business_bookings(organisation_id,request_id,marketplace_provider_id,marketplace_provider_name,starts_at,ends_at,status,created_by)
    values(o,r,2147483604,'Wrong supplier',now(),now()+interval '1 hour','confirmed',auth.uid());
  raise exception 'Wrong provider booked';
 exception when raise_exception then if sqlerrm<>'Choose the provider on the approved quotation' then raise;end if;end;
 insert into public.business_bookings(organisation_id,request_id,marketplace_provider_id,marketplace_provider_name,starts_at,ends_at,status,created_by,notes,response_token_hash,token_expires_at)
    values(o,r,2147483602,'QA Plumbing',today::timestamp at time zone 'Africa/Johannesburg',(today+1)::timestamp at time zone 'Africa/Johannesburg','pending',auth.uid(),'PRIVATE APPOINTMENT NOTE',reply_key,now()+interval '1 day')
    returning id into visit;
 -- Roll back this alternate path only so the same request can exercise success.
 begin
   perform public.business_set_request_status(o,r,'cancelled');
   if not exists(select 1 from public.business_bookings where id=visit and status='cancelled'
      and response_token_hash is null and token_expires_at is null) then raise exception 'Booking still actionable';end if;
   update public.business_bookings set status='confirmed',response_token_hash=null
      where id=visit and status='pending' and response_token_hash=reply_key;
   if found then raise exception 'Stale reply accepted';end if;
   begin
     update public.business_bookings set status='confirmed' where id=visit;
     raise exception 'Cancelled booking reopened';
   exception when raise_exception then if sqlerrm<>'This request is no longer open for bookings' then raise;end if;end;
   raise exception 'rollback alternate path' using errcode='ZX001';
 exception when sqlstate 'ZX001' then null;end;
 update public.business_bookings set status='confirmed',response_token_hash=null,responded_at=now()
   where id=visit and status='pending' and response_token_hash=reply_key;
 if not found then raise exception 'Booking reply failed';end if;
 update public.business_bookings set status='declined',response_token_hash=null
   where id=visit and status='pending' and response_token_hash=reply_key;
 if found then raise exception 'Duplicate reply accepted';end if;
end $$;
set local role authenticated;
do $$
declare r uuid:=current_setting('pm.request')::uuid; o uuid:=current_setting('pm.org')::uuid; x uuid:=current_setting('pm.link')::uuid;
 doc uuid:=current_setting('pm.doc')::uuid; j uuid; item jsonb;
begin
 perform set_config('request.jwt.claim.sub',current_setting('pm.other'),true);
 select * into item from public.maintenance_exchange_list(null,2147483602);
 if item->>'status' is distinct from 'approved' then raise exception 'Missing supplier confirmation';end if;
 if item->>'confirmedVisit' is distinct from ((now() at time zone 'Africa/Johannesburg')::date)::text or item::text like '%PRIVATE APPOINTMENT NOTE%' then raise exception 'Booking projection';end if;
 j:=public.provider_business_accept_quote(2147483602,doc,null);
 begin
   perform set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
   perform public.business_set_request_status(o,r,'closed');
   raise exception 'Closed before the provider could invoice';
 exception when raise_exception then
   if sqlerrm<>'Wait for the approved provider to submit an invoice before closing' then raise;end if;
 end;
 begin
   perform set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
   perform public.business_set_request_status(o,r,'cancelled');
   perform set_config('request.jwt.claim.sub',current_setting('pm.other'),true);
   select * into strict item from public.maintenance_exchange_list(null,2147483602);
   if item->>'jobStatus' is distinct from 'cancelled' or item->>'status' is distinct from 'cancelled' or item->>'confirmedVisit' is not null
     then raise exception 'Provider still sees an active visit';end if;
   begin
     update public.provider_business_jobs set status='in_progress' where id=j;
     raise exception 'Cancelled job advanced';
   exception when raise_exception then if sqlerrm<>'Linked manager approval required' then raise;end if;end;
   raise exception 'rollback alternate path' using errcode='ZX001';
 exception when sqlstate 'ZX001' then null;end;
 perform set_config('pm.job',j::text,true);
end $$;
reset role;
-- Replace a confirmed visit while a job already exists. Return to today to finish.
do $$
declare r uuid:=current_setting('pm.request')::uuid; o uuid:=current_setting('pm.org')::uuid;
 j uuid:=current_setting('pm.job')::uuid; d date:=(now() at time zone 'Africa/Johannesburg')::date;
begin
 perform set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
 update public.business_bookings set status='cancelled' where request_id=r and status='confirmed';
 if not exists(select 1 from public.provider_business_jobs where id=j and scheduled_for is null) then raise exception 'Stale date';end if;
 perform public.business_record_agreed_visit(o,r,2147483602,d+2,true);
 if not exists(select 1 from public.provider_business_jobs where id=j and scheduled_for=d+2) then raise exception 'Reschedule failed';end if;
 update public.business_bookings set status='cancelled' where request_id=r and status='confirmed';
 perform public.business_record_agreed_visit(o,r,2147483602,d,true);
 if not exists(select 1 from public.provider_business_jobs where id=j and scheduled_for=d) then raise exception 'Visit change not applied';end if;
 begin
   perform public.business_set_request_status(o,r,'cancelled');
   if exists(select 1 from public.business_bookings where request_id=r and status='confirmed') then raise exception 'Cancelled same-day visit is still confirmed';end if;
   raise exception 'rollback alternate path' using errcode='ZX001';
 exception when sqlstate 'ZX001' then null;end;
end $$;
set local role authenticated;
do $$
declare r uuid:=current_setting('pm.request')::uuid; o uuid:=current_setting('pm.org')::uuid; x uuid:=current_setting('pm.link')::uuid;
 j uuid:=current_setting('pm.job')::uuid; item jsonb;
begin
 perform set_config('request.jwt.claim.sub',current_setting('pm.other'),true);
 update public.provider_business_jobs set status='completed',completed_at=now() where id=j;
 insert into public.provider_business_invoices(provider_id,job_id,amount_cents,invoice_number) values(2147483602,j,82550,'QA-2026-1');
 set constraints all immediate;
 perform public.maintenance_exchange_action('invoice',x,true);
 begin
   perform public.maintenance_exchange_action('invoice',x,true);
   raise exception 'Duplicate invoice accepted';
 exception when raise_exception then if sqlerrm<>'Invoice already submitted' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
 select * into item from public.maintenance_exchange_list(r,null);
 if item->>'invoiceNumber' is distinct from 'QA-2026-1' or item->>'jobStatus' is distinct from 'completed' then raise exception 'Missing submitted invoice';end if;
 perform public.business_set_request_status(o,r,'completed');
 begin
   perform public.business_set_request_status(o,r,'closed');
   raise exception 'Unreviewed invoice bypassed';
 exception when raise_exception then if sqlerrm<>'Review the submitted invoice before closing' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('pm.other'),true);
 begin
   perform public.maintenance_exchange_action('review',x,true);
   raise exception 'Provider reviewed own invoice';
 exception when raise_exception then if sqlerrm<>'Exchange unavailable' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
 perform public.maintenance_exchange_action('review',x,true);
 select * into strict item from public.maintenance_exchange_list(r,null);
 if item->>'status' is distinct from 'reviewed' then raise exception 'Missing review';end if;
 begin
   perform public.business_record_financial(o,r,'invoice',900,true);
   raise exception 'Reviewed invoice replaced';
 exception when raise_exception then if sqlerrm<>'The reviewed provider invoice fixes this amount' then raise;end if;end;
 perform public.business_set_request_status(o,r,'closed');
 if not exists(select 1 from public.business_bookings where request_id=r and status='confirmed') then raise exception 'Same-day visit history missing';end if;
 if not exists(select 1 from public.business_requests where id=r and invoice_cost=825.50 and recorded_payment is null and status='closed') then raise exception 'Wrong total or unintended payment';end if;
 perform set_config('request.jwt.claim.sub',current_setting('pm.other'),true);
 select * into strict item from public.maintenance_exchange_list(null,2147483602);
 if item->>'status' is distinct from 'closed' or item->>'invoiceNumber' is distinct from 'QA-2026-1'
    or (item->>'canSendInvoice')::boolean is distinct from false then raise exception 'Provider did not see closure';end if;
end $$;
reset role;
rollback;
