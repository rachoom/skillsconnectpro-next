-- Commercial pilot: isolated organisations, sites and maintenance operations.
-- No consumer marketplace tables or payment paths are modified.
create extension if not exists pgcrypto;

create table public.business_organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 140),
  industry text not null default 'Property management',
  onboarding_status text not null default 'pilot' check (onboarding_status in ('pilot','active','paused')),
  created_at timestamptz not null default now()
);
create table public.business_memberships (
  organisation_id uuid not null references public.business_organisations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','manager','coordinator','finance','viewer')),
  created_at timestamptz not null default now(),
  primary key (organisation_id,user_id)
);
create index business_memberships_user_idx on public.business_memberships(user_id);

create or replace function public.business_role(p_organisation_id uuid)
returns text language sql stable security definer set search_path = public, pg_temp
as $$ select m.role from public.business_memberships m
       where m.organisation_id = p_organisation_id and m.user_id = (select auth.uid()) limit 1 $$;
revoke all on function public.business_role(uuid) from public, anon;
grant execute on function public.business_role(uuid) to authenticated;

create or replace function public.business_create(p_name text, p_industry text default 'Property management')
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 140 then raise exception 'Company name is required'; end if;
  if (select count(*) from public.business_memberships where user_id=auth.uid() and role='owner') >= 3
    then raise exception 'Contact the Skills Connect Pro team to add more business accounts'; end if;
  insert into public.business_organisations(name,industry)
    values (trim(p_name), left(coalesce(nullif(trim(p_industry),''),'Property management'),100)) returning id into v_id;
  insert into public.business_memberships(organisation_id,user_id,role) values(v_id,auth.uid(),'owner');
  return v_id;
end $$;
revoke all on function public.business_create(text,text) from public, anon;
grant execute on function public.business_create(text,text) to authenticated;

create or replace function public.business_add_member(p_organisation_id uuid,p_email text,p_role text)
returns void language plpgsql security definer set search_path = public, auth, pg_temp
as $$
declare v_user uuid;
begin
  if coalesce(public.business_role(p_organisation_id),'') <> 'owner' then raise exception 'Owner permission required'; end if;
  if p_role not in ('manager','coordinator','finance','viewer') then raise exception 'Invalid role'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email)) and email_confirmed_at is not null limit 1;
  if v_user is null then raise exception 'The person must first sign in with a confirmed email address'; end if;
  insert into public.business_memberships(organisation_id,user_id,role) values(p_organisation_id,v_user,p_role)
    on conflict (organisation_id,user_id) do update set role=excluded.role;
end $$;
revoke all on function public.business_add_member(uuid,text,text) from public, anon;
grant execute on function public.business_add_member(uuid,text,text) to authenticated;

create table public.business_sites (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.business_organisations(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 140),
  address text not null default '',
  property_type text not null default 'Other',
  reference text not null default '',
  manager_name text not null default '',
  created_at timestamptz not null default now(),
  unique(id,organisation_id)
);
create index business_sites_org_idx on public.business_sites(organisation_id,name);

create table public.business_contractors (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.business_organisations(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 2 and 140),
  trade text not null default 'General',
  contact_email text not null default '',
  contact_phone text not null default '',
  private_notes text not null default '',
  marketplace_provider_id text null,
  created_at timestamptz not null default now(),
  unique(id,organisation_id)
);
create index business_contractors_org_idx on public.business_contractors(organisation_id,trade);

create table public.business_contractor_documents (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.business_organisations(id) on delete cascade,
  contractor_id uuid not null,
  document_type text not null check(document_type in ('qualification','registration','insurance','health_safety','work_authorisation','reference','other')),
  status text not null default 'not_submitted' check(status in ('not_submitted','submitted','under_review','verified','expired','rejected')),
  expires_on date null,
  note text not null default '',
  reviewed_by uuid null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key(contractor_id,organisation_id) references public.business_contractors(id,organisation_id)
);
create index business_documents_org_idx on public.business_contractor_documents(organisation_id,contractor_id,expires_on);

create table public.business_requests (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.business_organisations(id) on delete cascade,
  site_id uuid not null,
  title text not null check (length(trim(title)) between 3 and 160),
  description text not null check (length(trim(description)) between 8 and 4000),
  category text not null default 'General',
  priority text not null default 'planned' check (priority in ('emergency','urgent','planned')),
  coordination text not null default 'self_managed' check (coordination in ('self_managed','assisted','managed')),
  status text not null default 'request_received' check (status in (
    'request_received','assessment_required','contractor_sourcing','awaiting_quotations','awaiting_approval',
    'approved','scheduled','in_progress','awaiting_confirmation','completed','closed','cancelled','disputed','on_hold')),
  preferred_at timestamptz null,
  due_at timestamptz null,
  estimated_cost numeric(12,2) null check (estimated_cost >= 0),
  approved_cost numeric(12,2) null check (approved_cost >= 0),
  invoice_cost numeric(12,2) null check (invoice_cost >= 0),
  recorded_payment numeric(12,2) null check (recorded_payment >= 0),
  assigned_contractor_id uuid null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(site_id,organisation_id) references public.business_sites(id,organisation_id),
  foreign key(assigned_contractor_id,organisation_id) references public.business_contractors(id,organisation_id),
  unique(id,organisation_id)
);
create index business_requests_org_status_idx on public.business_requests(organisation_id,status,created_at desc);
create index business_requests_site_idx on public.business_requests(site_id,created_at desc);

create table public.business_quotes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.business_organisations(id) on delete cascade,
  request_id uuid not null,
  contractor_id uuid null,
  contractor_name text not null check (length(trim(contractor_name)) between 2 and 140),
  amount numeric(12,2) not null check (amount >= 0),
  currency char(3) not null default 'ZAR',
  notes text not null default '',
  status text not null default 'submitted' check (status in ('submitted','revision_requested','approved','rejected')),
  recorded_by uuid not null references auth.users(id),
  decided_by uuid null references auth.users(id),
  decided_at timestamptz null,
  created_at timestamptz not null default now(),
  foreign key(request_id,organisation_id) references public.business_requests(id,organisation_id),
  foreign key(contractor_id,organisation_id) references public.business_contractors(id,organisation_id)
);
create index business_quotes_org_status_idx on public.business_quotes(organisation_id,status);
create index business_quotes_request_idx on public.business_quotes(request_id,created_at desc);
create unique index business_quotes_one_approved_per_request on public.business_quotes(request_id) where status='approved';

create table public.business_activity (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references public.business_organisations(id) on delete cascade,
  request_id uuid not null,
  actor_id uuid null references auth.users(id),
  event_type text not null,
  detail text not null,
  created_at timestamptz not null default now(),
  foreign key(request_id,organisation_id) references public.business_requests(id,organisation_id)
);
create index business_activity_request_idx on public.business_activity(request_id,created_at desc);

create table public.business_enquiries (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  contact_name text not null,
  email text not null,
  phone text not null default '',
  industry text not null default '',
  property_count text not null default '',
  monthly_volume text not null default '',
  current_process text not null default '',
  challenges text not null default '',
  outsourcing_interest text not null default '',
  enquiry_type text not null check(enquiry_type in ('demo','founding_partner')),
  status text not null default 'new' check(status in ('new','contacted','qualified','demo_booked','pilot','closed')),
  created_at timestamptz not null default now()
);

create table public.business_agreements (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.business_organisations(id) on delete cascade,
  label text not null,
  fee_type text not null check(fee_type in ('subscription','coordination','managed','custom')),
  amount numeric(12,2) not null check(amount >= 0),
  state text not null default 'proposed' check(state in ('proposed','invoiced','collected','cancelled')),
  created_at timestamptz not null default now()
);

-- All company records are private by default. Service-role access is reserved for the SCP pilot team.
alter table public.business_organisations enable row level security;
alter table public.business_memberships enable row level security;
alter table public.business_sites enable row level security;
alter table public.business_contractors enable row level security;
alter table public.business_contractor_documents enable row level security;
alter table public.business_requests enable row level security;
alter table public.business_quotes enable row level security;
alter table public.business_activity enable row level security;
alter table public.business_enquiries enable row level security;
alter table public.business_agreements enable row level security;

create policy business_org_read on public.business_organisations for select to authenticated
  using(public.business_role(id) is not null);
create policy business_members_read on public.business_memberships for select to authenticated
  using(public.business_role(organisation_id) is not null);
create policy business_sites_read on public.business_sites for select to authenticated
  using(public.business_role(organisation_id) is not null);
create policy business_sites_insert on public.business_sites for insert to authenticated
  with check(public.business_role(organisation_id) in ('owner','manager','coordinator'));
create policy business_sites_update on public.business_sites for update to authenticated
  using(public.business_role(organisation_id) in ('owner','manager'))
  with check(public.business_role(organisation_id) in ('owner','manager'));
create policy business_contractors_read on public.business_contractors for select to authenticated
  using(public.business_role(organisation_id) is not null);
create policy business_documents_read on public.business_contractor_documents for select to authenticated
  using(public.business_role(organisation_id) is not null);
create policy business_contractors_insert on public.business_contractors for insert to authenticated
  with check(public.business_role(organisation_id) in ('owner','manager','coordinator'));
create policy business_contractors_update on public.business_contractors for update to authenticated
  using(public.business_role(organisation_id) in ('owner','manager','coordinator'))
  with check(public.business_role(organisation_id) in ('owner','manager','coordinator'));
create policy business_requests_read on public.business_requests for select to authenticated
  using(public.business_role(organisation_id) is not null);
create policy business_quotes_read on public.business_quotes for select to authenticated
  using(public.business_role(organisation_id) is not null);
create policy business_activity_read on public.business_activity for select to authenticated
  using(public.business_role(organisation_id) is not null);
create policy business_agreements_read on public.business_agreements for select to authenticated
  using(public.business_role(organisation_id) in ('owner','finance'));

create or replace function public.business_keep_organisation()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.organisation_id <> old.organisation_id then raise exception 'A record cannot be moved between businesses'; end if;
  return new;
end $$;
create trigger business_sites_keep_org before update on public.business_sites
  for each row execute function public.business_keep_organisation();
create trigger business_contractors_keep_org before update on public.business_contractors
  for each row execute function public.business_keep_organisation();

-- Direct writes to requests, quotes, events, fees and enquiries stay closed to authenticated clients.
-- These operations use narrowly validated RPCs or the existing protected admin session.
create or replace function public.business_create_request(
  p_org uuid,p_site uuid,p_title text,p_description text,p_category text,
  p_priority text default 'planned',p_coordination text default 'self_managed',
  p_due_at timestamptz default null,p_estimated_cost numeric default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id uuid;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
  if not exists(select 1 from public.business_sites where id=p_site and organisation_id=p_org) then raise exception 'Site unavailable'; end if;
  if length(trim(coalesce(p_title,''))) not between 3 and 160 or length(trim(coalesce(p_description,''))) not between 8 and 4000
    then raise exception 'Provide a title and a description'; end if;
  if p_priority not in ('emergency','urgent','planned') or p_coordination not in ('self_managed','assisted','managed')
    then raise exception 'Invalid request options'; end if;
  if p_estimated_cost < 0 then raise exception 'Estimate cannot be negative'; end if;
  insert into public.business_requests(organisation_id,site_id,title,description,category,priority,coordination,due_at,estimated_cost,created_by)
    values(p_org,p_site,trim(p_title),trim(p_description),left(coalesce(p_category,'General'),80),p_priority,p_coordination,p_due_at,p_estimated_cost,auth.uid())
    returning id into v_id;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,v_id,auth.uid(),'created','Maintenance request received');
  return v_id;
end $$;
revoke all on function public.business_create_request(uuid,uuid,text,text,text,text,text,timestamptz,numeric) from public, anon;
grant execute on function public.business_create_request(uuid,uuid,text,text,text,text,text,timestamptz,numeric) to authenticated;

create or replace function public.business_set_request_status(p_org uuid,p_request uuid,p_status text)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_old text;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
  if p_status not in ('assessment_required','contractor_sourcing','awaiting_quotations','awaiting_approval',
    'scheduled','in_progress','awaiting_confirmation','completed','closed','cancelled','disputed','on_hold')
    then raise exception 'Invalid status'; end if;
  select status into v_old from public.business_requests where id=p_request and organisation_id=p_org for update;
  if v_old is null then raise exception 'Request unavailable'; end if;
  if v_old in ('closed','cancelled') then raise exception 'This request is closed'; end if;
  if v_old='awaiting_approval' and p_status in ('scheduled','in_progress','awaiting_confirmation','completed','closed')
    then raise exception 'A quotation must be approved first'; end if;
  if p_status in ('scheduled','in_progress','awaiting_confirmation','completed','closed')
    and exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=p_request)
    and not exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=p_request and status='approved')
    then raise exception 'A quotation must be approved first'; end if;
  update public.business_requests set status=p_status,updated_at=now() where id=p_request and organisation_id=p_org;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,p_request,auth.uid(),'status_changed',v_old || ' → ' || p_status);
end $$;
revoke all on function public.business_set_request_status(uuid,uuid,text) from public, anon;
grant execute on function public.business_set_request_status(uuid,uuid,text) to authenticated;

create or replace function public.business_record_quote(p_org uuid,p_request uuid,p_contractor_name text,p_amount numeric,p_notes text default '')
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id uuid;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
  if not exists(select 1 from public.business_requests where id=p_request and organisation_id=p_org and status not in ('closed','cancelled')) then raise exception 'Request unavailable'; end if;
  if exists(select 1 from public.business_quotes where request_id=p_request and organisation_id=p_org and status='approved')
    then raise exception 'This request already has an approved quotation'; end if;
  if length(trim(coalesce(p_contractor_name,''))) not between 2 and 140 or p_amount is null or p_amount < 0
    then raise exception 'Valid contractor name and amount required'; end if;
  insert into public.business_quotes(organisation_id,request_id,contractor_name,amount,notes,recorded_by)
    values(p_org,p_request,trim(p_contractor_name),p_amount,left(coalesce(p_notes,''),2000),auth.uid()) returning id into v_id;
  update public.business_requests set status='awaiting_approval',updated_at=now() where id=p_request and organisation_id=p_org;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,p_request,auth.uid(),'quote_recorded','Quotation recorded for approval');
  return v_id;
end $$;
revoke all on function public.business_record_quote(uuid,uuid,text,numeric,text) from public, anon;
grant execute on function public.business_record_quote(uuid,uuid,text,numeric,text) to authenticated;

create or replace function public.business_decide_quote(p_org uuid,p_quote uuid,p_decision text,p_confirm boolean)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_quote public.business_quotes%rowtype;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','manager','finance') then raise exception 'Approval permission required'; end if;
  if p_confirm is distinct from true then raise exception 'Explicit confirmation required'; end if;
  if p_decision not in ('approved','rejected','revision_requested') then raise exception 'Invalid decision'; end if;
  select * into v_quote from public.business_quotes where id=p_quote and organisation_id=p_org for update;
  if v_quote.id is null or v_quote.status <> 'submitted' then raise exception 'Quotation is not awaiting approval'; end if;
  if p_decision='approved' and exists(select 1 from public.business_quotes where request_id=v_quote.request_id and status='approved')
    then raise exception 'Another quotation is already approved'; end if;
  update public.business_quotes set status=p_decision,decided_by=auth.uid(),decided_at=now() where id=p_quote;
  if p_decision='approved' then
    update public.business_requests set status='approved',approved_cost=v_quote.amount,updated_at=now()
      where id=v_quote.request_id and organisation_id=p_org;
  end if;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,v_quote.request_id,auth.uid(),'quote_' || p_decision,'Quotation ' || replace(p_decision,'_',' '));
end $$;
revoke all on function public.business_decide_quote(uuid,uuid,text,boolean) from public, anon;
grant execute on function public.business_decide_quote(uuid,uuid,text,boolean) to authenticated;

-- Restrict grants as well as RLS: private tables are never exposed to anon.
revoke all on public.business_organisations,public.business_memberships,public.business_sites,
 public.business_contractors,public.business_requests,public.business_quotes,public.business_activity,
 public.business_enquiries,public.business_agreements,public.business_contractor_documents from anon;
grant select on public.business_organisations,public.business_memberships,public.business_sites,
 public.business_contractors,public.business_requests,public.business_quotes,public.business_activity,
 public.business_agreements,public.business_contractor_documents to authenticated;
grant insert,update on public.business_sites,public.business_contractors to authenticated;

create or replace function public.business_assign_contractor(p_org uuid,p_request uuid,p_contractor uuid)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_name text;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
  select display_name into v_name from public.business_contractors where id=p_contractor and organisation_id=p_org;
  if v_name is null then raise exception 'Contractor unavailable'; end if;
  update public.business_requests set assigned_contractor_id=p_contractor,updated_at=now()
    where id=p_request and organisation_id=p_org and status not in ('closed','cancelled');
  if not found then raise exception 'Request unavailable'; end if;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,p_request,auth.uid(),'contractor_assigned','Assigned contractor: ' || v_name);
end $$;
revoke all on function public.business_assign_contractor(uuid,uuid,uuid) from public, anon;
grant execute on function public.business_assign_contractor(uuid,uuid,uuid) to authenticated;

create or replace function public.business_record_financial(p_org uuid,p_request uuid,p_kind text,p_amount numeric,p_confirm boolean)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_previous numeric;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','finance') then raise exception 'Finance permission required'; end if;
  if p_confirm is distinct from true then raise exception 'Explicit confirmation required'; end if;
  if p_kind not in ('invoice','payment') or p_amount is null or p_amount < 0 then raise exception 'Invalid amount or record type'; end if;
  if p_kind='invoice' then
    select invoice_cost into v_previous from public.business_requests where id=p_request and organisation_id=p_org for update;
    if not found then raise exception 'Request unavailable'; end if;
    update public.business_requests set invoice_cost=p_amount,updated_at=now() where id=p_request and organisation_id=p_org;
  else
    select recorded_payment into v_previous from public.business_requests where id=p_request and organisation_id=p_org for update;
    if not found then raise exception 'Request unavailable'; end if;
    update public.business_requests set recorded_payment=p_amount,updated_at=now() where id=p_request and organisation_id=p_org;
  end if;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,p_request,auth.uid(),p_kind || '_recorded',
      initcap(p_kind) || ' total updated from ' || coalesce(v_previous::text,'not recorded') || ' to ' || p_amount::text || ' ZAR');
end $$;
revoke all on function public.business_record_financial(uuid,uuid,text,numeric,boolean) from public, anon;
grant execute on function public.business_record_financial(uuid,uuid,text,numeric,boolean) to authenticated;

create or replace function public.business_track_document(p_org uuid,p_contractor uuid,p_type text,p_expires_on date default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id uuid;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
  if p_type not in ('qualification','registration','insurance','health_safety','work_authorisation','reference','other')
    then raise exception 'Invalid document type'; end if;
  insert into public.business_contractor_documents(organisation_id,contractor_id,document_type,expires_on)
    values(p_org,p_contractor,p_type,p_expires_on) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.business_track_document(uuid,uuid,text,date) from public, anon;
grant execute on function public.business_track_document(uuid,uuid,text,date) to authenticated;
