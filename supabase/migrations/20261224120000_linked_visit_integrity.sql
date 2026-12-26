-- Only the selected provider's confirmed appointments can supply a linked job date.
-- Keep the latest confirmed day, as in maintenance_exchange_list, including history.
create function public.linked_visit_day(p_request uuid,p_provider integer)
returns date language sql stable set search_path='' as $$
 select (max(starts_at) at time zone 'Africa/Johannesburg')::date
 from public.business_bookings where request_id=p_request
 and marketplace_provider_id=p_provider and status='confirmed'
$$;
revoke all on function public.linked_visit_day(uuid,integer) from public,anon,authenticated;

alter table public.provider_business_jobs
 drop constraint provider_business_jobs_status_check,
 add constraint provider_business_jobs_status_check check (status in ('planned','in_progress','completed','cancelled'));

-- The exchange guard below authorises the parent cancellation and derives dates.
-- Authenticated users have no UPDATE grant on scheduled_for.
create or replace function public.provider_business_job_transition()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status in ('planned','in_progress') then
   if new.status=old.status and old.scheduled_for is distinct from new.scheduled_for then return new;end if;
   if new.status='cancelled' or (old.status='planned' and new.status='in_progress') then return new;end if;
   if new.status='completed' then
     if new.completed_at is null then raise exception 'Completion timestamp required';end if;
     return new;
   end if;
 end if;
 raise exception 'Job status transition not allowed';
end $$;

create or replace function public.check_exchange_job() returns trigger
language plpgsql security definer set search_path='' as $$
declare e public.maintenance_quote_exchange%rowtype; parent_state text; agreed date;
begin
 select * into e from public.maintenance_quote_exchange where document_id=new.quote_id;
 if not found then
   if new.status='cancelled' then raise exception 'Only a linked repair can cancel this job';end if;
   return new;
 end if;
 -- A simultaneous parent cancellation may already be waiting on this job.
 select r.status into parent_state from public.business_requests r join public.business_quotes b on b.request_id=r.id
 where r.id=e.request_id and b.id=e.offer_id and b.status='approved'
   and r.preferred_marketplace_provider_id=new.provider_id and e.provider_id=new.provider_id for update of r nowait;
 if new.status='cancelled' and parent_state='cancelled' then
   new.scheduled_for:=null;
   return new;
 end if;
 if parent_state is null or parent_state in ('cancelled','closed') or new.status='cancelled' then
   raise exception 'Linked manager approval required';
 end if;
 agreed:=public.linked_visit_day(e.request_id,e.provider_id);
 if tg_op='INSERT' and new.scheduled_for is not null and new.scheduled_for is distinct from agreed then
   raise exception 'Use the confirmed visit date on the repair';
 end if;
 new.scheduled_for:=agreed;
 if new.status='completed' and agreed>(now() at time zone 'Africa/Johannesburg')::date then
   raise exception 'A future visit is still confirmed. Ask the manager to change the visit before completing the job.';
 end if;
 return new;
end $$;

-- Events may arrive before or after a provider creates the job.
create function public.sync_linked_visit() returns trigger
language plpgsql security definer set search_path='' as $$
declare agreed date;
begin
 if new.marketplace_provider_id is null or
    (new.status<>'confirmed' and (tg_op='INSERT' or old.status<>'confirmed')) then return new;end if;
 perform 1 from public.business_requests where id=new.request_id for update nowait;
 if new.status='confirmed' and exists(
   select 1 from public.maintenance_quote_exchange x join public.provider_business_jobs j on j.quote_id=x.document_id
   where x.request_id=new.request_id and x.provider_id=new.marketplace_provider_id and j.status='completed'
 ) then raise exception 'The linked job is already complete';end if;
 agreed:=public.linked_visit_day(new.request_id,new.marketplace_provider_id);
 update public.provider_business_jobs j set scheduled_for=agreed
 from public.maintenance_quote_exchange x
 where x.request_id=new.request_id and x.provider_id=new.marketplace_provider_id
 and j.quote_id=x.document_id and j.provider_id=x.provider_id and j.status in ('planned','in_progress')
 and j.scheduled_for is distinct from agreed;
 return new;
end $$;
create trigger sync_linked_visit after insert or update of status,starts_at on public.business_bookings
 for each row execute function public.sync_linked_visit();
revoke all on function public.sync_linked_visit() from public,anon,authenticated;

-- Run after the parent write so the job guard can see the actual cancellation.
-- Any exception rolls back the whole request transition and its booking changes.
create function public.enforce_linked_outcome() returns trigger
language plpgsql security definer set search_path='' as $$
declare job_state text; doc uuid;
begin
 if new.status=old.status or new.status not in ('completed','closed','cancelled') then return new;end if;
 select e.document_id,j.status into doc,job_state
 from public.maintenance_quote_exchange e join public.business_quotes b on b.id=e.offer_id
 left join public.provider_business_jobs j on j.quote_id=e.document_id and j.provider_id=e.provider_id
 where e.request_id=new.id and b.status='approved';
 if not found then return new;end if;
 if new.status='cancelled' then
   if job_state='completed' then raise exception 'The provider completed this job. Review the invoice before closing.';end if;
   update public.provider_business_jobs set status='cancelled',scheduled_for=null
     where quote_id=doc and status in ('planned','in_progress');
 elsif job_state is distinct from 'completed' then
   raise exception 'Wait for the approved provider to mark the job completed';
 end if;
 return new;
end $$;
create trigger enforce_linked_outcome after update of status on public.business_requests
 for each row execute function public.enforce_linked_outcome();
revoke all on function public.enforce_linked_outcome() from public,anon,authenticated;

-- Explicitly record an agreement made outside SCP. No messages or delivery claims.
create function public.business_record_agreed_visit(p_org uuid,p_request uuid,p_provider integer,p_day date,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare r public.business_requests%rowtype; visit uuid; today date:=(now() at time zone 'Africa/Johannesburg')::date;
begin
 if auth.uid() is null or coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator')
   then raise exception 'Permission denied';end if;
 if p_confirm is distinct from true or p_day is null or p_day not between today and today+365 then
   raise exception 'Confirm the agreed date within the next year';end if;
 select * into r from public.business_requests where id=p_request and organisation_id=p_org for update;
 if not found or r.status in ('closed','cancelled','completed') or r.preferred_marketplace_provider_id is distinct from p_provider
    or not exists (select 1 from public.maintenance_quote_exchange x join public.business_quotes q on q.id=x.offer_id
       where x.request_id=r.id and x.provider_id=p_provider and q.status='approved')
   then raise exception 'Choose the provider on the approved quotation';end if;
 if exists(select 1 from public.business_bookings where request_id=r.id and
    (status in ('pending','proposed') or (status='confirmed' and (starts_at at time zone 'Africa/Johannesburg')::date>=today)))
   then raise exception 'Already booked. Review the existing visit before recording another.';end if;
 insert into public.business_bookings(organisation_id,request_id,marketplace_provider_id,marketplace_provider_name,starts_at,ends_at,status,created_by)
 values(p_org,r.id,p_provider,r.preferred_marketplace_provider_name,p_day::timestamp at time zone 'Africa/Johannesburg',
   (p_day+1)::timestamp at time zone 'Africa/Johannesburg','confirmed',auth.uid()) returning id into visit;
 insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
 values(p_org,r.id,auth.uid(),'booking_confirmed','Manager recorded an agreed SCP visit for '||p_day||'. No notification sent.');
 return visit;
end $$;
revoke all on function public.business_record_agreed_visit(uuid,uuid,integer,date,boolean) from public,anon;
grant execute on function public.business_record_agreed_visit(uuid,uuid,integer,date,boolean) to authenticated;

-- Keep the tenant projection tenancy-scoped. Expose calendar days only.
create or replace function public.pm_tenant_snapshot(p_org uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not public.pm_tenant_member(p_org) then raise exception 'Tenant portal unavailable'; end if;
 select jsonb_build_object(
  'workspace',(select jsonb_build_object('name',display_name,'accent',accent,'email',contact_email,'phone',contact_phone,'modules',modules) from public.pm_workspaces where organisation_id=p_org),
  'tenancies',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'unit_id',t.unit_id,'starts_on',t.starts_on,'ends_on',t.ends_on,'rent_cents',t.rent_cents,'due_day',t.due_day,'lease_ends_on',t.lease_ends_on,'unit_name',u.name)) from public.pm_tenancies t join public.pm_units u on u.id=t.unit_id where t.organisation_id=p_org and public.pm_owns_tenancy(p_org,t.id)),'[]'::jsonb),
  'ledger',case when public.pm_enabled(p_org,'rent') then coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'tenancy_id',l.tenancy_id,'kind',l.kind,'amount_cents',l.amount_cents,'effective_on',l.effective_on,'due_on',l.due_on,'description',l.description,'reference',l.reference,'reverses_id',l.reverses_id)) from public.pm_ledger l where l.organisation_id=p_org and public.pm_owns_tenancy(p_org,l.tenancy_id)),'[]'::jsonb) else '[]'::jsonb end,
  'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'tenancy_id',r.tenancy_id,'title',r.title,'status',r.status,'priority',r.priority,'created_at',r.created_at,
    'visit_days',array(
      select (v.starts_at at time zone 'Africa/Johannesburg')::date
      from public.business_bookings v where v.organisation_id=p_org and v.request_id=r.id
      and v.status='confirmed' and r.status not in ('closed','cancelled','completed')
      and (v.starts_at at time zone 'Africa/Johannesburg')::date >= (now() at time zone 'Africa/Johannesburg')::date
      order by v.starts_at
    ))) from public.business_requests r where r.organisation_id=p_org and public.pm_owns_tenancy(p_org,r.tenancy_id)),'[]'::jsonb),
  'documents',case when public.pm_enabled(p_org,'documents') then coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'label',d.label)) from public.pm_documents d where d.organisation_id=p_org and d.tenant_visible and public.pm_owns_tenancy(p_org,d.tenancy_id)),'[]'::jsonb) else '[]'::jsonb end
 ) into result;
 return result;
end $$;
