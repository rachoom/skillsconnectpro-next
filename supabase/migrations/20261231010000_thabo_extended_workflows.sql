-- Default-off reviewed extension. Historical observations start at deployment;
-- synthetic or guessed backfill is deliberately prohibited.
begin;
alter table public.pm_thabo_rent_pilot_grants add column extended_action_scopes text[] not null default '{}'
 check(extended_action_scopes <@ array['ext_consent','ext_availability','ext_quote_request','ext_booking','ext_cancellation','ext_statement','ext_tariff','ext_invoice_offset','ext_invite']::text[]);
create table public.pm_occupancy_observations(
 id bigint generated always as identity primary key,organisation_id uuid not null references public.pm_workspaces(organisation_id),
 unit_id uuid not null, site_name text not null,unit_name text not null,status text not null check(status in ('occupied','vacant','inactive')),
 observed_at timestamptz not null default clock_timestamp()
);
create index pm_occupancy_history on public.pm_occupancy_observations(organisation_id,observed_at,unit_id);
alter table public.pm_occupancy_observations enable row level security;
revoke all on public.pm_occupancy_observations from public,anon,authenticated,service_role;
create table public.pm_occupancy_coverage(organisation_id uuid primary key references public.pm_workspaces(organisation_id),starts_at timestamptz not null default clock_timestamp());
alter table public.pm_occupancy_coverage enable row level security;
revoke all on public.pm_occupancy_coverage from public,anon,authenticated,service_role;
-- Lock units/sites during baseline capture so a mutation cannot fall between the snapshot and triggers.
lock table public.pm_units,public.business_sites,public.pm_workspaces in share row exclusive mode;
insert into public.pm_occupancy_coverage(organisation_id) select organisation_id from public.pm_workspaces;
insert into public.pm_occupancy_observations(organisation_id,unit_id,site_name,unit_name,status,observed_at)
 select u.organisation_id,u.id,s.name,u.name,case when u.archived_at is not null or s.archived_at is not null then 'inactive' else u.occupancy_status end,c.starts_at
 from public.pm_units u join public.business_sites s on s.id=u.site_id and s.organisation_id=u.organisation_id join public.pm_occupancy_coverage c on c.organisation_id=u.organisation_id;
create function public.pm_observe_occupancy() returns trigger language plpgsql security definer set search_path='' as $$
declare u public.pm_units%rowtype;s public.business_sites%rowtype;v_org uuid;v_unit uuid;
begin
 if tg_table_name='pm_workspaces' then
  insert into public.pm_occupancy_coverage(organisation_id) values(new.organisation_id) on conflict do nothing;return new;
 elsif tg_table_name='pm_units' then
  if tg_op='DELETE' then u:=old;else u:=new;end if;
  select * into s from public.business_sites where id=u.site_id and organisation_id=u.organisation_id;
  if s.id is not null then insert into public.pm_occupancy_observations(organisation_id,unit_id,site_name,unit_name,status)
   values(u.organisation_id,u.id,s.name,u.name,case when tg_op='DELETE' or u.archived_at is not null or s.archived_at is not null then 'inactive' else u.occupancy_status end);end if;
  if tg_op='DELETE' then return old;end if;return new;
 else
  if tg_op='DELETE' then s:=old;else s:=new;end if;
  insert into public.pm_occupancy_observations(organisation_id,unit_id,site_name,unit_name,status)
   select x.organisation_id,x.id,s.name,x.name,case when tg_op='DELETE' or x.archived_at is not null or s.archived_at is not null then 'inactive' else x.occupancy_status end from public.pm_units x where x.site_id=s.id and x.organisation_id=s.organisation_id;
  if tg_op='DELETE' then return old;end if;return new;
 end if;
end $$;
revoke all on function public.pm_observe_occupancy() from public,anon,authenticated,service_role;
create trigger pm_observe_workspace after insert on public.pm_workspaces for each row execute function public.pm_observe_occupancy();
create trigger pm_observe_unit after insert or update of occupancy_status,archived_at,name,site_id or delete on public.pm_units for each row execute function public.pm_observe_occupancy();
create trigger pm_observe_site after update of archived_at,name or delete on public.business_sites for each row execute function public.pm_observe_occupancy();
create function public.pm_thabo_historical_vacancy(p_org uuid,p_month date) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_start timestamptz;v_end timestamptz;v_coverage timestamptz;v_rows jsonb;
begin
 if public.business_role(p_org) is null or public.business_role(p_org) not in ('owner','manager','finance','viewer') or not public.pm_enabled(p_org,'property') then raise exception 'Property history unavailable';end if;
 if p_month is null or p_month<>date_trunc('month',p_month)::date or p_month>date_trunc('month',now() at time zone 'Africa/Johannesburg')::date then raise exception 'Choose a recorded month';end if;
 v_start:=p_month::timestamp at time zone 'Africa/Johannesburg';v_end:=least((p_month+interval '1 month') at time zone 'Africa/Johannesburg',now());
 select starts_at into v_coverage from public.pm_occupancy_coverage where organisation_id=p_org;
 if v_coverage is null or v_coverage>v_start then return jsonb_build_object('status','coverage_missing','coverageStartsAt',v_coverage);end if;
 -- Find recorded vacant intervals overlapping the exact window. A vacancy
 -- is not inferred from a missing lease or from today's unit status.
 with events as (select *,lead(observed_at) over(partition by unit_id order by observed_at,id) ended_at from public.pm_occupancy_observations where organisation_id=p_org and observed_at<v_end),
 matched as (select distinct unit_id,site_name,unit_name from events where status='vacant' and coalesce(ended_at,v_end)>greatest(observed_at,v_start) and observed_at<v_end)
 select coalesce(jsonb_agg(to_jsonb(m) order by site_name,unit_name,unit_id),'[]') into v_rows from (select * from matched order by site_name,unit_name,unit_id limit 101) m;
 return jsonb_build_object('status','ok','rows',v_rows,'periodStart',p_month,'through',v_end,'meaning','Recorded physical vacancy at any point in the covered period');
end $$;
revoke all on function public.pm_thabo_historical_vacancy(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_historical_vacancy(uuid,date) to authenticated;

-- The owner records actual prior contractor consent and date-specific availability.
-- A directory entry alone never establishes either. Contact changes invalidate consent.
create table public.pm_thabo_contractor_consent(
 organisation_id uuid not null, contractor_id uuid not null,phone text not null,allowed boolean not null,actor_id uuid not null references auth.users(id),recorded_at timestamptz not null default now(),
 primary key(organisation_id,contractor_id),foreign key(contractor_id,organisation_id) references public.business_contractors(id,organisation_id)
);
create table public.pm_thabo_contractor_availability(
 organisation_id uuid not null,contractor_id uuid not null,site_id uuid not null,available_on date not null,available boolean not null,actor_id uuid not null references auth.users(id),recorded_at timestamptz not null default now(),
 primary key(organisation_id,contractor_id,site_id,available_on),foreign key(contractor_id,organisation_id) references public.business_contractors(id,organisation_id),foreign key(site_id,organisation_id) references public.business_sites(id,organisation_id)
);
alter table public.pm_thabo_contractor_consent enable row level security;
alter table public.pm_thabo_contractor_availability enable row level security;
revoke all on public.pm_thabo_contractor_consent,public.pm_thabo_contractor_availability from public,anon,authenticated,service_role;
create function public.pm_thabo_available_contractors(p_org uuid,p_site uuid,p_trade text,p_day date,p_count int) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_rows jsonb;
begin
 if public.business_role(p_org) is null or public.business_role(p_org) not in ('owner','manager') or not public.pm_enabled(p_org,'property') then raise exception 'Contractor access unavailable';end if;
 if p_count is null or p_count not between 1 and 10 or p_trade is null or length(p_trade) not between 2 and 80 or p_day is null or p_day<(now() at time zone 'Africa/Johannesburg')::date or p_day>(now() at time zone 'Africa/Johannesburg')::date+90 or not exists(select 1 from public.business_sites where organisation_id=p_org and id=p_site and archived_at is null) then raise exception 'Specify property, trade and visit date';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by display_name,id),'[]') into v_rows from (
 select c.id,c.display_name,c.trade,a.recorded_at from public.pm_thabo_contractor_availability a join public.business_contractors c on c.id=a.contractor_id and c.organisation_id=p_org
 where a.organisation_id=p_org and a.site_id=p_site and a.available_on=p_day and a.available and a.recorded_at>=now()-interval '7 days' and lower(trim(c.trade))=lower(trim(p_trade))
 and not exists(select 1 from public.business_bookings b where b.organisation_id=p_org and b.contractor_id=c.id and b.status in ('confirmed','pending','proposed') and b.starts_at<(p_day+1)::timestamp at time zone 'Africa/Johannesburg' and b.ends_at>p_day::timestamp at time zone 'Africa/Johannesburg')
 order by c.display_name,c.id limit p_count) x;
 return jsonb_build_object('status','ok','rows',v_rows,'date',p_day);
end $$;
revoke all on function public.pm_thabo_available_contractors(uuid,uuid,text,date,int) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_available_contractors(uuid,uuid,text,date,int) to authenticated;

create table public.pm_thabo_extended_actions(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null references public.pm_workspaces(organisation_id),actor_id uuid not null references auth.users(id),
 action text not null,inputs jsonb not null,snapshot jsonb not null,action_date date not null,created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '10 minutes',
 cancelled_at timestamptz,completed_at timestamptz,result jsonb,check((completed_at is null)=(result is null)),check(cancelled_at is null or completed_at is null)
);
create table public.pm_thabo_outbox(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null references public.pm_workspaces(organisation_id),proposal_id uuid not null references public.pm_thabo_extended_actions(id),
 channel text not null check(channel in ('whatsapp','email')),purpose text not null,recipient text not null,recipient_id uuid not null,subject text not null,body text not null,
 params jsonb not null default '[]',booking_id uuid references public.business_bookings(id),dedupe_key text not null,
 state text not null default 'queued' check(state in ('queued','sending','submitted','failed','unknown','blocked')),provider_id text,created_at timestamptz not null default now(),attempted_at timestamptz,updated_at timestamptz not null default now(),
 unique(organisation_id,dedupe_key),unique(proposal_id,recipient_id),check((state='submitted')=(provider_id is not null))
);
create table public.pm_thabo_invoice_offsets(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null,tenancy_id uuid not null,deposit_id uuid not null references public.pm_ledger(id),invoice_id uuid not null references public.pm_ledger(id),deposit_entry_id uuid not null unique references public.pm_ledger(id),credit_entry_id uuid not null unique references public.pm_ledger(id),amount_cents bigint not null check(amount_cents>0),proposal_id uuid not null unique references public.pm_thabo_extended_actions(id),
 foreign key(tenancy_id,organisation_id) references public.pm_tenancies(id,organisation_id)
);
alter table public.pm_thabo_extended_actions enable row level security;
alter table public.pm_thabo_outbox enable row level security;
alter table public.pm_thabo_invoice_offsets enable row level security;
revoke all on public.pm_thabo_extended_actions,public.pm_thabo_outbox,public.pm_thabo_invoice_offsets from public,anon,authenticated,service_role;
create index pm_thabo_extended_actor on public.pm_thabo_extended_actions(organisation_id,actor_id,created_at);
create index pm_thabo_outbox_proposal on public.pm_thabo_outbox(proposal_id);
create function public.pm_thabo_ext_scope(p_org uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.pm_thabo_require_rent_pilot(p_org);
 perform 1 from public.business_memberships where organisation_id=p_org and user_id=auth.uid() and role='owner' for share;
 if not found then raise exception 'Extended workflow requires owner permission';end if;
 perform 1 from public.pm_workspaces where organisation_id=p_org and 'property'=any(modules) and (p_action<>'ext_tariff' or 'utilities'=any(modules)) and (p_action not in ('ext_invoice_offset','ext_statement') or 'rent'=any(modules)) for share;
 if not found then raise exception 'Required workflow module inactive';end if;
 perform 1 from public.pm_thabo_rent_pilot_grants where organisation_id=p_org and actor_id=auth.uid() and enabled and expires_at>now() and test_tenancy_id is not null and p_action=any(extended_action_scopes) and (p_action<>'ext_invoice_offset' or owner_ledger_enabled and financial_real_enabled) for share;
 if not found then raise exception 'This workflow is not enabled in the extended pilot';end if;
end $$;
revoke all on function public.pm_thabo_ext_scope(uuid,text) from public,anon,authenticated,service_role;
create function public.pm_thabo_phone(v text) returns text language sql immutable set search_path='' as $$
 select case when regexp_replace(coalesce(v,''),'[^0-9]','','g') ~ '^0[0-9]{9}$' then '27'||substring(regexp_replace(v,'[^0-9]','','g'),2) when regexp_replace(coalesce(v,''),'[^0-9]','','g') ~ '^27[0-9]{9}$' then regexp_replace(v,'[^0-9]','','g') else null end
$$;
revoke all on function public.pm_thabo_phone(text) from public,anon,authenticated,service_role;
create function public.pm_thabo_ext_snapshot(p_org uuid,p_action text,p jsonb,p_date date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.business_contractors%rowtype;s public.business_sites%rowtype;j public.business_requests%rowtype;b public.business_bookings%rowtype;
 t public.pm_tenancies%rowtype;n public.pm_tenants%rowtype;u public.pm_units%rowtype;dep public.pm_ledger%rowtype;inv public.pm_ledger%rowtype;
 v_ids uuid[];v_id uuid;v_day date;v_month date;v_end date;v_phone text;v_amount bigint;v_balance bigint;v_held bigint;v_used bigint;v_rows jsonb;v_recipients jsonb:='[]';v_summary jsonb;v_label text;v_hash text;v_body text;v_key text;v_count int;v_open bigint;v_closing bigint;
begin
 perform public.pm_thabo_ext_scope(p_org,p_action);
 if jsonb_typeof(p) is distinct from 'object' or p_date is distinct from (now() at time zone 'Africa/Johannesburg')::date then raise exception 'Invalid workflow date or inputs';end if;
 if p_action in ('ext_consent','ext_availability') then
  if jsonb_typeof(p->'contractorId') is distinct from 'string' or jsonb_typeof(p->'allowed') is distinct from 'boolean' then raise exception 'Invalid contractor evidence';end if;
  select * into c from public.business_contractors where organisation_id=p_org and id=(p->>'contractorId')::uuid for update;
  if not found then raise exception 'Private contractor unavailable';end if;
  if p_action='ext_consent' then
   if (p-array['contractorId','allowed'])<>'{}' then raise exception 'Invalid contractor evidence';end if;
   v_phone:=public.pm_thabo_phone(c.contact_phone);if v_phone is null then raise exception 'Valid contractor phone required';end if;
   v_label:='Record prior contractor WhatsApp consent';v_summary:=jsonb_build_array(c.display_name,'Number: +'||v_phone,case when (p->>'allowed')::boolean then 'Owner attests contractor previously opted in to job messages.' else 'Withdraw consent; no future Thabo WhatsApp messages.' end,'This is an evidence record; no message is sent.');
   v_hash:=md5(to_jsonb(c)::text||coalesce((select to_jsonb(x)::text from public.pm_thabo_contractor_consent x where organisation_id=p_org and contractor_id=c.id),''));
  else
   if (p-array['contractorId','siteId','day','allowed'])<>'{}' or jsonb_typeof(p->'siteId') is distinct from 'string' or p->>'day' is null then raise exception 'Invalid contractor evidence';end if;
   v_day:=(p->>'day')::date;
   select * into s from public.business_sites where organisation_id=p_org and id=(p->>'siteId')::uuid and archived_at is null for share;
   if s.id is null or v_day<p_date or v_day>p_date+90 then raise exception 'Specify property and visit date within 90 days';end if;
   v_label:='Record contractor-reported availability';v_summary:=jsonb_build_array(c.display_name,s.name||' · '||v_day,case when (p->>'allowed')::boolean then 'Contractor reported available; not a confirmed booking.' else 'Contractor reported unavailable.' end);
   v_hash:=md5(to_jsonb(c)::text||to_jsonb(s)::text||coalesce((select to_jsonb(x)::text from public.pm_thabo_contractor_availability x where organisation_id=p_org and contractor_id=c.id and site_id=s.id and available_on=v_day),''));
  end if;
 elsif p_action in ('ext_quote_request','ext_invite','ext_booking','ext_cancellation') then
  if (p-array['requestId','contractorIds','day','bookingId'])<>'{}' or jsonb_typeof(p->'requestId') is distinct from 'string' then raise exception 'Invalid contractor workflow';end if;
  select * into j from public.business_requests where organisation_id=p_org and id=(p->>'requestId')::uuid for update;
  if not found or p_action<>'ext_cancellation' and j.status in ('closed','cancelled','completed') then raise exception 'Exact open maintenance request required';end if;
  select * into s from public.business_sites where organisation_id=p_org and id=j.site_id and archived_at is null for share;
  if not found then raise exception 'Active property unavailable';end if;
  if p_action='ext_cancellation' then
   if (p-array['requestId','bookingId'])<>'{}' or jsonb_typeof(p->'bookingId') is distinct from 'string' then raise exception 'Exact booking required';end if;
   select * into b from public.business_bookings where organisation_id=p_org and request_id=j.id and id=(p->>'bookingId')::uuid and contractor_id is not null and marketplace_provider_id is null and status in ('pending','proposed','confirmed') for update;
   if not found then raise exception 'Exact active private contractor booking required';end if;
   v_ids:=array[b.contractor_id];v_day:=(b.starts_at at time zone 'Africa/Johannesburg')::date;
  else
   if jsonb_typeof(p->'contractorIds') is distinct from 'array' then raise exception 'Select exact private contractor recipients';end if;
   select array_agg(x::uuid order by x) into v_ids from jsonb_array_elements_text(p->'contractorIds') x;
   if v_ids is null or cardinality(v_ids) not between 1 and 3 or cardinality(v_ids)<>(select count(distinct x) from unnest(v_ids) x) or p_action<>'ext_invite' and cardinality(v_ids)<>1 then raise exception 'Select one contractor or up to three distinct invitees';end if;
   if p_action='ext_quote_request' and j.assigned_contractor_id is distinct from v_ids[1] then raise exception 'Assigned contractor changed; review the request';end if;
   if p_action='ext_booking' then
    if p->>'day' is null or (p-array['requestId','contractorIds','day'])<>'{}' then raise exception 'Exact visit date required';end if;
    v_day:=(p->>'day')::date;
    if v_day<p_date or v_day>p_date+90 then raise exception 'Choose a visit date within 90 days';end if;
    if exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=j.id) and not exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=j.id and status='approved' and contractor_id=v_ids[1]) then raise exception 'Exact contractor quotation must be approved before booking';end if;
    if exists(select 1 from public.business_bookings where organisation_id=p_org and contractor_id=v_ids[1] and status in ('pending','proposed','confirmed') and starts_at<(v_day+1)::timestamp at time zone 'Africa/Johannesburg' and ends_at>v_day::timestamp at time zone 'Africa/Johannesburg') then raise exception 'Contractor already has a recorded visit or request that day';end if;
   elsif (p-array['requestId','contractorIds'])<>'{}' then raise exception 'Invalid quote invitation details';end if;
  end if;
  v_label:=case p_action when 'ext_quote_request' then 'Request quotation from assigned contractor' when 'ext_invite' then 'Invite selected contractors to quote' when 'ext_booking' then 'Request contractor visit (pending acceptance)' else 'Cancel exact booking and notify contractor' end;
  v_summary:=jsonb_build_array(j.title||' · '||s.name,case when v_day is not null then 'Visit date: '||v_day else 'Request written price and scope; no approval or booking.' end);
  foreach v_id in array v_ids loop
   select * into c from public.business_contractors where organisation_id=p_org and id=v_id for update;
   v_phone:=public.pm_thabo_phone(c.contact_phone);
   if c.id is null or v_phone is null or not exists(select 1 from public.pm_thabo_contractor_consent where organisation_id=p_org and contractor_id=c.id and phone=v_phone and allowed) then raise exception 'Recorded WhatsApp consent and current contractor phone required';end if;
   if exists(select 1 from public.business_contractors x where x.organisation_id=p_org and x.id<>c.id and public.pm_thabo_phone(x.contact_phone)=v_phone) then raise exception 'Contractor phone is shared or ambiguous';end if;
   v_key:=case when p_action in ('ext_invite','ext_quote_request') then 'quote_invitation' else p_action end||':'||j.id||':'||c.id||':'||coalesce(b.id::text,v_day::text,p_date::text);
   if exists(select 1 from public.pm_thabo_outbox where organisation_id=p_org and dedupe_key=v_key) then raise exception 'Matching communication already recorded; inspect delivery status';end if;
   v_body:=case p_action when 'ext_cancellation' then 'The visit for '||j.title||' at '||s.name||' on '||v_day||' is cancelled. Please do not attend.' when 'ext_booking' then 'Please respond to the visit request for '||j.title||' at '||s.name||' on '||v_day||'.' else 'Please provide a written quotation for '||j.title||' at '||s.name||'.' end;
   v_recipients:=v_recipients||jsonb_build_array(jsonb_build_object('id',c.id,'name',c.display_name,'phone',v_phone,'body',v_body,'key',v_key));
   v_summary:=v_summary||jsonb_build_array(c.display_name||' · +'||v_phone,v_body);
  end loop;
  -- Never expose the full tenant record to a contractor. Only job title and property.
  v_hash:=md5(to_jsonb(j)::text||to_jsonb(s)::text||coalesce(to_jsonb(b)::text,'')||v_recipients::text);
 elsif p_action='ext_statement' then
  if (p-array['tenancyId','month'])<>'{}' or jsonb_typeof(p->'tenancyId') is distinct from 'string' or p->>'month' is null or p->>'month' !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then raise exception 'Exact tenancy and statement month required';end if;
  v_month:=((p->>'month')||'-01')::date;v_end:=least((v_month+interval '1 month - 1 day')::date,p_date);
  if v_month>p_date then raise exception 'Statement period is in the future';end if;
  select * into t from public.pm_tenancies where organisation_id=p_org and id=(p->>'tenancyId')::uuid and starts_on<=v_end and (ends_on is null or ends_on>=v_month) for update;
  if not found then raise exception 'Exact tenancy for statement period required';end if;
  select * into n from public.pm_tenants where organisation_id=p_org and id=t.tenant_id for share;
  select * into u from public.pm_units where organisation_id=p_org and id=t.unit_id for share;
  select * into s from public.business_sites where organisation_id=p_org and id=u.site_id for share;
  if n.email is null or n.email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or not exists(select 1 from auth.users a where a.id=n.user_id and a.email_confirmed_at is not null and lower(a.email)=lower(n.email)) then raise exception 'Tenant must have a matching confirmed account email';end if;
  if exists(select 1 from public.pm_tenants x where x.organisation_id=p_org and x.id<>n.id and lower(x.email)=lower(n.email)) then raise exception 'Tenant email is shared or ambiguous';end if;
  select count(*) filter(where l.effective_on between v_month and v_end),coalesce(sum(l.amount_cents) filter(where l.effective_on<v_month and coalesce(o.kind,l.kind) not in ('deposit','deposit_refund','deposit_allocation')),0),coalesce(sum(l.amount_cents) filter(where coalesce(o.kind,l.kind) not in ('deposit','deposit_refund','deposit_allocation')),0),
   coalesce(string_agg(l.effective_on||' | '||l.kind||' | '||l.description||' | R'||to_char(l.amount_cents::numeric/100,'FM999999999990.00'),E'\n' order by l.effective_on,l.created_at,l.id) filter(where l.effective_on between v_month and v_end), 'No entries in this period.'),md5(coalesce(jsonb_agg(to_jsonb(l) order by l.id)::text,'[]'))
   into v_count,v_open,v_closing,v_body,v_hash from public.pm_ledger l left join public.pm_ledger o on o.id=l.reverses_id where l.organisation_id=p_org and l.tenancy_id=t.id and l.effective_on<=v_end;
  if v_count>80 or length(v_body)>15000 then raise exception 'Statement too large for reviewed email; use statement export';end if;
  v_body:=n.name||E'\n'||s.name||' / '||u.name||E'\nRental statement '||v_month||' to '||v_end||E'\nOpening rental balance R'||to_char(v_open::numeric/100,'FM999999999990.00')||E'\n'||v_body||E'\nClosing rental balance R'||to_char(v_closing::numeric/100,'FM999999999990.00')||E'\nDeposit entries are separate from rent; recorded payments are not bank reconciled.';
  v_hash:=md5(v_hash||to_jsonb(n)::text||to_jsonb(t)::text||v_body);
  v_key:='statement:'||t.id||':'||v_month||':'||v_hash;
  if exists(select 1 from public.pm_thabo_outbox where organisation_id=p_org and dedupe_key=v_key) then raise exception 'Matching communication already recorded; inspect delivery status';end if;
  v_label:='Email rental statement to verified tenant account';v_summary:=jsonb_build_array('To: '||n.email,'Period: '||v_month||' to '||v_end,v_body);
  v_recipients:=jsonb_build_array(jsonb_build_object('id',n.id,'email',n.email,'body',v_body,'key',v_key));
 elsif p_action='ext_tariff' then
  if (p-array['siteId','kind','rateCents','day'])<>'{}' or jsonb_typeof(p->'siteId') is distinct from 'string' or (p->>'kind' is null or p->>'kind' not in ('water','electricity')) or jsonb_typeof(p->'rateCents') is distinct from 'number' or p->>'rateCents' !~ '^[0-9]{1,7}$' or p->>'day' is null or (p->>'day')::date<>p_date then raise exception 'Specify property, agreed rate and today as effective date';end if;
  v_amount:=(p->>'rateCents')::bigint;
  select * into s from public.business_sites where organisation_id=p_org and id=(p->>'siteId')::uuid and archived_at is null for update;
  if not found then raise exception 'Active property unavailable';end if;
  -- Lock unit and meter rows; actual boundary readings are mandatory, so no
  -- prior consumption is silently repriced under the new rate.
  perform 1 from public.pm_units where organisation_id=p_org and site_id=s.id and archived_at is null for share;
  perform 1 from public.pm_meters m join public.pm_units x on x.id=m.unit_id and x.organisation_id=p_org where m.organisation_id=p_org and x.site_id=s.id and x.archived_at is null and m.kind=p->>'kind' order by m.id for update of m;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'unit',x.name,'meter',m.name,'old',m.tariff_cents,'fixed',m.fixed_cents,'reading',r.id) order by m.id),'[]') into v_rows from public.pm_meters m join public.pm_units x on x.id=m.unit_id and x.organisation_id=p_org left join public.pm_readings r on r.organisation_id=p_org and r.meter_id=m.id and r.reading_on=p_date where m.organisation_id=p_org and x.site_id=s.id and x.archived_at is null and m.kind=p->>'kind';
  if jsonb_array_length(v_rows) not between 1 and 80 or exists(select 1 from jsonb_array_elements(v_rows) x where x->>'reading' is null) then raise exception 'Every scoped meter needs an actual reading today at the old tariff (maximum 80 meters)';end if;
  if exists(select 1 from public.pm_readings where organisation_id=p_org and meter_id in (select (x->>'id')::uuid from jsonb_array_elements(v_rows) x) and reading_on>p_date) then raise exception 'Future readings conflict with tariff change';end if;
  if not exists(select 1 from jsonb_array_elements(v_rows) x where (x->>'old')::numeric<>v_amount) then raise exception 'All scoped meters already have that tariff';end if;
  v_label:='Change prospective utility tariff';v_summary:=jsonb_build_array(s.name||' · '||(p->>'kind'),'Effective after today’s recorded boundary readings: '||p_date,'New variable rate R'||to_char(v_amount::numeric/100,'FM9999990.00')||' per '||case when p->>'kind'='water' then 'kL' else 'kWh' end,'Existing readings, bills and fixed charges unchanged.')||(select jsonb_agg((x->>'unit')||' / '||(x->>'meter')||': R'||to_char((x->>'old')::numeric/100,'FM9999990.000000')||' → R'||to_char(v_amount::numeric/100,'FM9999990.00') order by x->>'unit',x->>'meter') from jsonb_array_elements(v_rows) x);
  v_hash:=md5(v_rows::text||to_jsonb(s)::text);
 elsif p_action='ext_invoice_offset' then
  if (p-array['tenancyId','depositRef','invoiceRef','amountCents'])<>'{}' or jsonb_typeof(p->'tenancyId') is distinct from 'string' or jsonb_typeof(p->'depositRef') is distinct from 'string' or jsonb_typeof(p->'invoiceRef') is distinct from 'string' or jsonb_typeof(p->'amountCents') is distinct from 'number' or p->>'amountCents' !~ '^[1-9][0-9]{0,7}$' then raise exception 'Exact deposit reference, invoice reference and amount required';end if;
  v_amount:=(p->>'amountCents')::bigint;
  select * into t from public.pm_tenancies where organisation_id=p_org and id=(p->>'tenancyId')::uuid for update;
  if not found then raise exception 'Exact tenancy required';end if;
  select * into u from public.pm_units where organisation_id=p_org and id=t.unit_id for share;
  select * into n from public.pm_tenants where organisation_id=p_org and id=t.tenant_id for share;
  select * into s from public.business_sites where organisation_id=p_org and id=u.site_id for share;
  if (select count(*) from public.pm_ledger where organisation_id=p_org and tenancy_id=t.id and kind='deposit' and reference=p->>'depositRef' and lower(trim(description))='key deposit' and effective_on<=p_date)<>1 or
   (select count(*) from public.pm_ledger where organisation_id=p_org and tenancy_id=t.id and kind in ('rent','charge','utility') and reference=p->>'invoiceRef' and effective_on<=p_date)<>1 then raise exception 'Unique explicitly labelled key deposit and invoice references required';end if;
  select * into dep from public.pm_ledger where organisation_id=p_org and tenancy_id=t.id and kind='deposit' and reference=p->>'depositRef' and lower(trim(description))='key deposit' and effective_on<=p_date;
  select * into inv from public.pm_ledger where organisation_id=p_org and tenancy_id=t.id and kind in ('rent','charge','utility') and reference=p->>'invoiceRef' and effective_on<=p_date;
  -- Existing unallocated payments, credits, refunds or reversals make specific
  -- invoice/deposit balances unprovable. Never assume FIFO or mislabel a receipt.
  if exists(select 1 from public.pm_ledger l where l.organisation_id=p_org and l.tenancy_id=t.id and l.effective_on<=p_date and l.kind in ('payment','credit','deposit_refund','deposit_allocation','reversal') and not exists(select 1 from public.pm_thabo_invoice_offsets x where x.organisation_id=p_org and x.tenancy_id=t.id and l.id in (x.deposit_entry_id,x.credit_entry_id))) then raise exception 'Unallocated receipts, credits or reversals require reconciliation before invoice-specific offset';end if;
  select dep.amount_cents-coalesce(sum(amount_cents) filter(where deposit_id=dep.id),0),inv.amount_cents-coalesce(sum(amount_cents) filter(where invoice_id=inv.id),0) into v_held,v_balance from public.pm_thabo_invoice_offsets where organisation_id=p_org and tenancy_id=t.id;
  if v_amount>least(v_held,v_balance,10000000) then raise exception 'Amount exceeds verified remaining key deposit or invoice balance';end if;
  select md5(coalesce(jsonb_agg(to_jsonb(l) order by id)::text,'[]')) into v_hash from public.pm_ledger l where organisation_id=p_org and tenancy_id=t.id;
  v_rows:=jsonb_build_object('depositId',dep.id,'invoiceId',inv.id,'depositBefore',v_held,'invoiceBefore',v_balance);
  v_label:='Allocate recorded key deposit to exact invoice';v_summary:=jsonb_build_array(n.name||' · '||s.name||' / '||u.name,'Key deposit ref: '||dep.reference,'Invoice ref: '||inv.reference||' · '||inv.description,'Offset R'||to_char(v_amount::numeric/100,'FM9999990.00'),'Key deposit remaining R'||to_char((v_held-v_amount)::numeric/100,'FM9999990.00'),'Invoice remaining R'||to_char((v_balance-v_amount)::numeric/100,'FM9999990.00'),'Paired noncash ledger entries. No money moved.');
 else raise exception 'Unsupported extended workflow';end if;
 return jsonb_build_object('action',p_action,'inputs',p,'date',p_date,'label',v_label,'summary',v_summary,'hash',v_hash,'rows',v_rows,'recipients',v_recipients,'requestTitle',j.title,'siteName',s.name,'day',v_day);
end $$;
revoke all on function public.pm_thabo_ext_snapshot(uuid,text,jsonb,date) from public,anon,authenticated,service_role;
create function public.pm_thabo_prepare_extended(p_org uuid,p_action text,p_values jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.pm_thabo_extended_actions%rowtype;d date:=(now() at time zone 'Africa/Johannesburg')::date;s jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 perform pg_advisory_xact_lock(hashtextextended('thabo-extended:'||p_org,0));
 s:=public.pm_thabo_ext_snapshot(p_org,p_action,p_values,d);
 if (select count(*) from public.pm_thabo_extended_actions where organisation_id=p_org and actor_id=auth.uid() and created_at>now()-interval '1 hour')>=30 then raise exception 'Too many recent workflow previews';end if;
 insert into public.pm_thabo_extended_actions(organisation_id,actor_id,action,inputs,snapshot,action_date) values(p_org,auth.uid(),p_action,p_values,s,d) returning * into v;
 return (s-array['hash','rows','recipients','requestTitle','siteName','day'])||jsonb_build_object('id',v.id,'expiresAt',v.expires_at);
end $$;
create function public.pm_thabo_finish_extended(p_org uuid,p_id uuid,p_confirm boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.pm_thabo_extended_actions%rowtype;s jsonb;p jsonb;rec jsonb;v_record uuid;v_booking uuid;v_token text;v_start timestamptz;v_end timestamptz;v_recipient uuid;v_row jsonb;v_second uuid;v_amount bigint;v_outcomes int:=0;v_result jsonb;v_count int;
begin
 if auth.uid() is null or p_confirm is null then raise exception 'Explicit decision required';end if;
 perform pg_advisory_xact_lock(hashtextextended('thabo-extended:'||p_org,0));
 select * into v from public.pm_thabo_extended_actions where organisation_id=p_org and actor_id=auth.uid() and id=p_id for update;
 if not found then raise exception 'Workflow unavailable';end if;
 perform public.pm_thabo_ext_scope(p_org,v.action);
 if v.completed_at is not null then
  if not p_confirm then raise exception 'Workflow already recorded';end if;
  return v.result||jsonb_build_object('replayed',true);
 end if;
 if not p_confirm then update public.pm_thabo_extended_actions set cancelled_at=coalesce(cancelled_at,now()) where id=v.id;return jsonb_build_object('status','cancelled');end if;
 if v.cancelled_at is not null or v.expires_at<=now() then raise exception 'Workflow preview expired or cancelled';end if;
 p:=v.inputs;if v.action='ext_booking' then lock table public.business_bookings in share row exclusive mode;end if;s:=public.pm_thabo_ext_snapshot(p_org,v.action,p,v.action_date);
 if s is distinct from v.snapshot then raise exception 'Workflow records changed; prepare a fresh preview';end if;
 case v.action
 when 'ext_consent' then
  v_record:=(p->>'contractorId')::uuid;
  insert into public.pm_thabo_contractor_consent(organisation_id,contractor_id,phone,allowed,actor_id) select p_org,c.id,public.pm_thabo_phone(c.contact_phone),(p->>'allowed')::boolean,auth.uid() from public.business_contractors c where c.organisation_id=p_org and c.id=v_record
   on conflict(organisation_id,contractor_id) do update set phone=excluded.phone,allowed=excluded.allowed,actor_id=excluded.actor_id,recorded_at=now();
 when 'ext_availability' then
  v_record:=(p->>'contractorId')::uuid;
  insert into public.pm_thabo_contractor_availability(organisation_id,contractor_id,site_id,available_on,available,actor_id) values(p_org,v_record,(p->>'siteId')::uuid,(p->>'day')::date,(p->>'allowed')::boolean,auth.uid())
   on conflict(organisation_id,contractor_id,site_id,available_on) do update set available=excluded.available,actor_id=excluded.actor_id,recorded_at=now();
 when 'ext_tariff' then
  v_record:=(p->>'siteId')::uuid;v_amount:=(p->>'rateCents')::bigint;
  -- Scope already locked and all affected rows explicitly reviewed.
  update public.pm_meters set tariff_cents=v_amount where organisation_id=p_org and id in(select (x->>'id')::uuid from jsonb_array_elements(s->'rows') x);
  get diagnostics v_count=row_count;
  if v_count<>jsonb_array_length(s->'rows') then raise exception 'Tariff readback mismatch';end if;
  if exists(select 1 from public.pm_meters where organisation_id=p_org and id in(select (x->>'id')::uuid from jsonb_array_elements(s->'rows') x) and tariff_cents<>v_amount) then raise exception 'Tariff readback mismatch';end if;
 when 'ext_invoice_offset' then
  v_amount:=(p->>'amountCents')::bigint;
  insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,description,reference,source_key,actor_id) values(p_org,(p->>'tenancyId')::uuid,'deposit_allocation',-v_amount,v.action_date,'Key deposit allocation to specific invoice',p->>'invoiceRef','thabo-allocation:'||v.id||':deposit',auth.uid()) returning id into v_record;
  insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,description,reference,source_key,actor_id) values(p_org,(p->>'tenancyId')::uuid,'credit',-v_amount,v.action_date,'Noncash credit from key deposit offset',p->>'invoiceRef','thabo-allocation:'||v.id||':credit',auth.uid()) returning id into v_second;
  insert into public.pm_thabo_invoice_offsets(organisation_id,tenancy_id,deposit_id,invoice_id,deposit_entry_id,credit_entry_id,amount_cents,proposal_id) values(p_org,(p->>'tenancyId')::uuid,(s->'rows'->>'depositId')::uuid,(s->'rows'->>'invoiceId')::uuid,v_record,v_second,v_amount,v.id);
  if not exists(select 1 from public.pm_ledger where id=v_record and kind='deposit_allocation' and amount_cents=-v_amount) or not exists(select 1 from public.pm_ledger where id=v_second and kind='credit' and amount_cents=-v_amount) then raise exception 'Invoice offset readback mismatch';end if;
 when 'ext_booking' then
  v_token:=rtrim(translate(encode(decode(replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),'hex'),'base64'),'+/','-_'),'=');
  v_start:=(p->>'day')::date::timestamp at time zone 'Africa/Johannesburg';v_end:=v_start+interval '24 hours';
  insert into public.business_bookings(organisation_id,request_id,contractor_id,starts_at,ends_at,notes,status,delivery_status,response_token_hash,token_expires_at,created_by)
   values(p_org,(p->>'requestId')::uuid,(s->'recipients'->0->>'id')::uuid,v_start,v_end,'Thabo reviewed visit request','pending','failed',encode(sha256(convert_to(v_token,'UTF8')),'hex'),least(v_end,now()+interval '30 days'),auth.uid()) returning id into v_booking;
  v_record:=v_booking;
 when 'ext_cancellation' then
  v_booking:=(p->>'bookingId')::uuid;
  update public.business_bookings set status='cancelled',response_token_hash=null,updated_at=now() where organisation_id=p_org and id=v_booking and status in ('pending','proposed','confirmed') returning id into v_record;
  if v_record is null then raise exception 'Booking cancellation not verified';end if;
 else
  if v.action not in ('ext_quote_request','ext_invite','ext_statement') then raise exception 'Unsupported extended workflow';end if;
  v_record:=v.id;
 end case;
 for rec in select * from jsonb_array_elements(s->'recipients') loop
  v_recipient:=(rec->>'id')::uuid;
  insert into public.pm_thabo_outbox(organisation_id,proposal_id,channel,purpose,recipient,recipient_id,subject,body,params,booking_id,dedupe_key)
  values(p_org,v.id,case when v.action='ext_statement' then 'email' else 'whatsapp' end,v.action,coalesce(rec->>'email',rec->>'phone'),v_recipient,
   case when v.action='ext_statement' then 'SCP rental statement' else s->>'label' end,rec->>'body',
   case when v.action='ext_booking' then jsonb_build_array(rec->>'name',(s->>'requestTitle')||' at '||(s->>'siteName'),s->>'day',v_token)
    when v.action='ext_statement' then '[]'::jsonb else jsonb_build_array(rec->>'name',rec->>'body') end,
   v_booking,rec->>'key');
  v_outcomes:=v_outcomes+1;
 end loop;
 if v.action in ('ext_booking','ext_cancellation','ext_quote_request','ext_invite') then
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail) values(p_org,(p->>'requestId')::uuid,auth.uid(),'thabo_'||v.action,(s->>'label')||' saved; external delivery not yet verified.');
 end if;
 insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail) values(p_org,auth.uid(),'thabo_'||v.action,v_record,'Reviewed workflow '||v.id||'; outbound messages queued: '||v_outcomes);
 v_result:=jsonb_build_object('status','recorded','id',v_record,'action',v.action,'label',s->>'label','replayed',false,'outboxCount',v_outcomes,'proposalId',v.id);
 update public.pm_thabo_extended_actions set completed_at=now(),result=v_result where id=v.id;
 return v_result;
end $$;
revoke all on function public.pm_thabo_prepare_extended(uuid,text,jsonb),public.pm_thabo_finish_extended(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_prepare_extended(uuid,text,jsonb),public.pm_thabo_finish_extended(uuid,uuid,boolean) to authenticated;

-- Only the trusted delivery service can claim a reviewed message. No automatic
-- retries after any network attempt: a timeout is unknown, not permission to resend.
create function public.pm_thabo_claim_outbox(p_org uuid,p_actor uuid,p_proposal uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.pm_thabo_extended_actions%rowtype;r public.pm_thabo_outbox%rowtype;v_rows jsonb:='[]';v_valid boolean;
begin
 select * into v from public.pm_thabo_extended_actions where id=p_proposal and organisation_id=p_org and actor_id=p_actor and completed_at is not null for share;
 if not found then raise exception 'Reviewed workflow unavailable';end if;
 if not exists(select 1 from public.business_memberships where organisation_id=p_org and user_id=p_actor and role='owner') or not exists(select 1 from public.pm_thabo_rent_pilot_grants where organisation_id=p_org and actor_id=p_actor and enabled and expires_at>now() and test_tenancy_id is not null and v.action=any(extended_action_scopes)) or not exists(select 1 from public.pm_workspaces where organisation_id=p_org and 'property'=any(modules) and (v.action<>'ext_statement' or 'rent'=any(modules))) then raise exception 'Outbound permission unavailable';end if;
 for r in select * from public.pm_thabo_outbox where organisation_id=p_org and proposal_id=p_proposal and state='queued' order by id for update loop
  if r.channel='whatsapp' then
   v_valid:=exists(select 1 from public.business_contractors c join public.pm_thabo_contractor_consent x on x.organisation_id=c.organisation_id and x.contractor_id=c.id where c.organisation_id=p_org and c.id=r.recipient_id and x.allowed and x.phone=r.recipient and public.pm_thabo_phone(c.contact_phone)=r.recipient);
  else
   v_valid:=exists(select 1 from public.pm_tenants n join auth.users a on a.id=n.user_id where n.organisation_id=p_org and n.id=r.recipient_id and a.email_confirmed_at is not null and lower(a.email)=lower(r.recipient) and lower(n.email)=lower(r.recipient));
  end if;
  if r.channel='whatsapp' and exists(select 1 from public.business_contractors where organisation_id=p_org and id<>r.recipient_id and public.pm_thabo_phone(contact_phone)=r.recipient) then v_valid:=false;end if;
  if r.channel='email' and exists(select 1 from public.pm_tenants where organisation_id=p_org and id<>r.recipient_id and lower(email)=lower(r.recipient)) then v_valid:=false;end if;
  if r.purpose='ext_booking' and not exists(select 1 from public.business_bookings where organisation_id=p_org and id=r.booking_id and status='pending' and token_expires_at>now()) then v_valid:=false;end if;
  if r.purpose='ext_cancellation' and not exists(select 1 from public.business_bookings where organisation_id=p_org and id=r.booking_id and status='cancelled') then v_valid:=false;end if;
  if not v_valid or r.created_at<now()-interval '10 minutes' then update public.pm_thabo_outbox set state='blocked',updated_at=now() where id=r.id;continue;end if;
  update public.pm_thabo_outbox set state='sending',attempted_at=now(),updated_at=now() where id=r.id;
  v_rows:=v_rows||jsonb_build_array(to_jsonb(r));
 end loop;
 return v_rows;
end $$;
create function public.pm_thabo_finish_delivery(p_org uuid,p_id uuid,p_state text,p_provider_id text) returns boolean language plpgsql security definer set search_path='' as $$
declare r public.pm_thabo_outbox%rowtype;
begin
 if p_state not in ('submitted','failed','unknown') or (p_state='submitted')<>(p_provider_id is not null) or length(coalesce(p_provider_id,''))>300 then raise exception 'Invalid delivery outcome';end if;
 update public.pm_thabo_outbox set state=p_state,provider_id=p_provider_id,updated_at=now() where organisation_id=p_org and id=p_id and state='sending' returning * into r;
 if not found then return false;end if;
 if r.purpose='ext_booking' and p_state='submitted' then update public.business_bookings set delivery_status='sent',delivery_message_id=p_provider_id where organisation_id=p_org and id=r.booking_id;end if;
 return true;
end $$;
create function public.pm_thabo_delivery_status(p_org uuid,p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.pm_thabo_extended_actions where organisation_id=p_org and actor_id=auth.uid() and id=p_id and completed_at is not null) or public.business_role(p_org) is distinct from 'owner' then raise exception 'Workflow unavailable';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('state',case when state='sending' then 'unknown' else state end,'purpose',purpose) order by id) from public.pm_thabo_outbox where organisation_id=p_org and proposal_id=p_id),'[]');
end $$;
revoke all on function public.pm_thabo_claim_outbox(uuid,uuid,uuid),public.pm_thabo_finish_delivery(uuid,uuid,text,text),public.pm_thabo_delivery_status(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_claim_outbox(uuid,uuid,uuid),public.pm_thabo_finish_delivery(uuid,uuid,text,text) to service_role;
grant execute on function public.pm_thabo_delivery_status(uuid,uuid) to authenticated;
create function public.pm_thabo_recent_outbound(p_org uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.business_role(p_org) is distinct from 'owner' or not public.pm_enabled(p_org,'property') then raise exception 'Workflow unavailable';end if;
 return jsonb_build_object('status','ok','rows',coalesce((select jsonb_agg(to_jsonb(x) order by created_at desc,id) from (
  select r.id,r.purpose,r.created_at,case when r.state='sending' then 'unknown' else r.state end state,
   case when r.channel='email' then coalesce(n.name,'Tenant') else coalesce(c.display_name,'Contractor') end recipient_name
  from public.pm_thabo_outbox r left join public.pm_tenants n on r.channel='email' and n.organisation_id=p_org and n.id=r.recipient_id left join public.business_contractors c on r.channel='whatsapp' and c.organisation_id=p_org and c.id=r.recipient_id
  where r.organisation_id=p_org and (r.channel<>'email' or public.pm_enabled(p_org,'rent')) order by r.created_at desc,r.id limit 20) x),'[]'));
end $$;
revoke all on function public.pm_thabo_recent_outbound(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_recent_outbound(uuid) to authenticated;
commit;
