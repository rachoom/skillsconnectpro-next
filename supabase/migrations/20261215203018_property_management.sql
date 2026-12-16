-- Property Management extends the existing business organisation and site records.
create table public.pm_workspaces (
 organisation_id uuid primary key references public.business_organisations(id),
 slug text unique not null check(slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
 display_name text not null check(length(display_name) between 2 and 140),
 contact_email text not null default '', contact_phone text not null default '',
 accent text not null default '#ffda20' check(accent ~ '^#[0-9a-fA-F]{6}$'),
 modules text[] not null default array['property','rent','utilities','expenses','documents'],
 agreement_note text not null default '', created_at timestamptz not null default now()
);
alter table public.business_sites add column archived_at timestamptz;
create table public.pm_units (
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.pm_workspaces(organisation_id),
 site_id uuid not null, name text not null check(length(trim(name)) between 1 and 120),
 unit_type text not null default 'Residential', asking_rent_cents bigint not null default 0 check(asking_rent_cents>=0),
 archived_at timestamptz, created_at timestamptz not null default now(),
 foreign key(site_id,organisation_id) references public.business_sites(id,organisation_id), unique(id,organisation_id), unique(organisation_id,site_id,name)
);
create table public.pm_tenants (
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.pm_workspaces(organisation_id),
 name text not null check(length(trim(name)) between 2 and 140), email text not null default '', phone text not null default '',
 emergency_contact text not null default '', notes text not null default '',
 status text not null default 'prospective' check(status in ('prospective','active','notice','former')),
 user_id uuid references auth.users(id), created_at timestamptz not null default now(), unique(id,organisation_id)
);
create table public.pm_tenancies (
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.pm_workspaces(organisation_id),
 unit_id uuid not null, tenant_id uuid not null, starts_on date not null, ends_on date, lease_ends_on date,
 rent_cents bigint not null check(rent_cents>=0), due_day int not null default 1 check(due_day between 1 and 28),
 created_at timestamptz not null default now(), check(ends_on is null or ends_on>=starts_on),
 check(lease_ends_on is null or lease_ends_on>=starts_on),
 foreign key(unit_id,organisation_id) references public.pm_units(id,organisation_id),
 foreign key(tenant_id,organisation_id) references public.pm_tenants(id,organisation_id), unique(id,organisation_id)
);
create index pm_tenancies_unit on public.pm_tenancies(organisation_id,unit_id,starts_on,ends_on);
create table public.pm_ledger (
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.pm_workspaces(organisation_id),
 tenancy_id uuid not null, kind text not null check(kind in ('rent','utility','charge','payment','credit','deposit','deposit_refund','reversal')),
 amount_cents bigint not null check(amount_cents<>0), effective_on date not null, due_on date,
 description text not null check(length(trim(description)) between 2 and 500), reference text not null default '',
 source_key text not null, reverses_id uuid unique references public.pm_ledger(id),
 actor_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
 foreign key(tenancy_id,organisation_id) references public.pm_tenancies(id,organisation_id),
 unique(organisation_id,source_key), check((kind in ('payment','credit','deposit_refund') and amount_cents<0) or kind='reversal' or (kind in ('rent','utility','charge','deposit') and amount_cents>0))
);
create index pm_ledger_tenancy on public.pm_ledger(organisation_id,tenancy_id,effective_on);
create table public.pm_meters (
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.pm_workspaces(organisation_id),
 unit_id uuid not null, name text not null, kind text not null check(kind in ('water','electricity')),
 tariff_cents numeric(14,4) not null check(tariff_cents>=0), fixed_cents bigint not null default 0 check(fixed_cents>=0),
 initial_reading numeric(14,3) not null check(initial_reading>=0), installed_on date not null,
 foreign key(unit_id,organisation_id) references public.pm_units(id,organisation_id), unique(id,organisation_id)
);
create table public.pm_readings (
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.pm_workspaces(organisation_id),
 meter_id uuid not null, tenancy_id uuid not null, reading_on date not null, previous numeric(14,3) not null,
 current_value numeric(14,3) not null check(current_value>=0), consumption numeric(14,3) not null check(consumption>=0),
 tariff_cents numeric(14,4) not null, fixed_cents bigint not null, amount_cents bigint not null check(amount_cents>=0),
 reset_note text not null default '', ledger_id uuid unique references public.pm_ledger(id),
 actor_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
 foreign key(meter_id,organisation_id) references public.pm_meters(id,organisation_id),
 foreign key(tenancy_id,organisation_id) references public.pm_tenancies(id,organisation_id),
 unique(organisation_id,meter_id,reading_on), unique(id,organisation_id)
);
create table public.pm_expenses (
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.pm_workspaces(organisation_id),
 site_id uuid not null, unit_id uuid, request_id uuid, category text not null, description text not null,
 amount_cents bigint not null check(amount_cents>0), effective_on date not null, reference text not null default '',
 source_key text not null, reverses_id uuid unique references public.pm_expenses(id), voided_at timestamptz,
 actor_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
 foreign key(site_id,organisation_id) references public.business_sites(id,organisation_id),
 foreign key(unit_id,organisation_id) references public.pm_units(id,organisation_id),
 foreign key(request_id,organisation_id) references public.business_requests(id,organisation_id),
 unique(organisation_id,source_key), unique(organisation_id,request_id)
);
create table public.pm_audit (
 id bigint generated always as identity primary key, organisation_id uuid not null references public.pm_workspaces(organisation_id),
 actor_id uuid references auth.users(id), action text not null, detail text not null, record_id uuid,
 created_at timestamptz not null default now()
);
alter table public.business_requests add column unit_id uuid, add column tenancy_id uuid;
alter table public.business_requests add foreign key(unit_id,organisation_id) references public.pm_units(id,organisation_id),
 add foreign key(tenancy_id,organisation_id) references public.pm_tenancies(id,organisation_id);
create table public.pm_documents (
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.pm_workspaces(organisation_id),
 site_id uuid, tenancy_id uuid, request_id uuid, label text not null, object_path text unique not null,
 mime_type text not null, tenant_visible boolean not null default false,
 created_at timestamptz not null default now(),
 foreign key(site_id,organisation_id) references public.business_sites(id,organisation_id),
 foreign key(tenancy_id,organisation_id) references public.pm_tenancies(id,organisation_id),
 foreign key(request_id,organisation_id) references public.business_requests(id,organisation_id)
);

create function public.pm_enabled(p_org uuid,p_module text default 'property') returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from public.pm_workspaces where organisation_id=p_org and 'property'=any(modules) and p_module=any(modules))
$$;
create function public.pm_staff(p_org uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select public.pm_enabled(p_org) and coalesce(public.business_role(p_org),'') in ('owner','manager','finance','viewer')
$$;
create function public.pm_owns_tenancy(p_org uuid,p_tenancy uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select public.pm_enabled(p_org,'tenant_portal') and exists(select 1 from public.pm_tenancies t join public.pm_tenants n on n.id=t.tenant_id and n.organisation_id=t.organisation_id where t.id=p_tenancy and t.organisation_id=p_org and n.user_id=auth.uid())
$$;

do $$ declare t text; begin
 foreach t in array array['pm_workspaces','pm_units','pm_tenants','pm_tenancies','pm_ledger','pm_meters','pm_readings','pm_expenses','pm_audit','pm_documents'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
create policy pm_workspace_read on public.pm_workspaces for select to authenticated using(public.business_role(organisation_id) is not null or exists(select 1 from public.pm_tenants where organisation_id=pm_workspaces.organisation_id and user_id=auth.uid()));
create policy pm_units_read on public.pm_units for select to authenticated using(public.pm_staff(organisation_id) or exists(select 1 from public.pm_tenancies where unit_id=pm_units.id and public.pm_owns_tenancy(organisation_id,id)));
create policy pm_tenants_read on public.pm_tenants for select to authenticated using(public.pm_staff(organisation_id) or (public.pm_enabled(organisation_id,'tenant_portal') and user_id=auth.uid()));
create policy pm_tenancies_read on public.pm_tenancies for select to authenticated using(public.pm_staff(organisation_id) or public.pm_owns_tenancy(organisation_id,id));
create policy pm_ledger_read on public.pm_ledger for select to authenticated using((public.pm_staff(organisation_id) and public.pm_enabled(organisation_id,'rent')) or (public.pm_enabled(organisation_id,'rent') and public.pm_owns_tenancy(organisation_id,tenancy_id)));
create policy pm_meters_read on public.pm_meters for select to authenticated using(public.pm_staff(organisation_id) and public.pm_enabled(organisation_id,'utilities'));
create policy pm_readings_read on public.pm_readings for select to authenticated using(public.pm_staff(organisation_id) and public.pm_enabled(organisation_id,'utilities'));
create policy pm_expenses_read on public.pm_expenses for select to authenticated using(public.pm_staff(organisation_id) and public.pm_enabled(organisation_id,'expenses'));
create policy pm_audit_read on public.pm_audit for select to authenticated using(public.pm_staff(organisation_id));
create policy pm_documents_read on public.pm_documents for select to authenticated using(public.pm_enabled(organisation_id,'documents') and (public.pm_staff(organisation_id) or (tenant_visible and public.pm_owns_tenancy(organisation_id,tenancy_id))));
-- A tenant can see only requests submitted for their own tenancy, never provider contacts or other company data.
create policy pm_tenant_requests_read on public.business_requests for select to authenticated using(public.pm_owns_tenancy(organisation_id,tenancy_id));

create function public.pm_mutate(p_org uuid,p_action text,p jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r text; v_id uuid; v_unit public.pm_units%rowtype; v_t public.pm_tenancies%rowtype;
 v_l public.pm_ledger%rowtype; v_meter public.pm_meters%rowtype; v_read public.pm_readings%rowtype;
 v_date date; v_end date; v_amount bigint; v_previous numeric; v_consumption numeric; v_source text; v_count int:=0;
 v_uid uuid; v_name text; v_status text; v_site uuid; v_tenant uuid; v_old public.pm_expenses%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 r:=coalesce(public.business_role(p_org),'');
 if p_action='activate' then
  if r<>'owner' then raise exception 'Owner permission required'; end if;
  insert into public.pm_workspaces(organisation_id,slug,display_name) select p_org, 'business-'||replace(p_org::text,'-',''),name from public.business_organisations where id=p_org on conflict do nothing;
  return jsonb_build_object('ok',true);
 end if;
 if not public.pm_enabled(p_org) then raise exception 'Property Management is not active'; end if;
 if p_action='tenant_request' then
  if not public.pm_owns_tenancy(p_org,(p->>'tenancyId')::uuid) then raise exception 'Permission denied'; end if;
  select * into v_t from public.pm_tenancies where id=(p->>'tenancyId')::uuid and organisation_id=p_org;
  if v_t.ends_on is not null and v_t.ends_on<current_date then raise exception 'This tenancy has ended'; end if;
  select site_id into v_site from public.pm_units where id=v_t.unit_id and organisation_id=p_org;
  insert into public.business_requests(organisation_id,site_id,unit_id,tenancy_id,title,description,category,priority,coordination,created_by)
   values(p_org,v_site,v_t.unit_id,v_t.id,left(p->>'title',160),left(p->>'description',4000),'General',coalesce(p->>'priority','planned'),'self_managed',auth.uid()) returning id into v_id;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail) values(p_org,v_id,auth.uid(),'created','Tenant maintenance request received');
 elsif p_action='settings' then
  if r<>'owner' then raise exception 'Owner permission required'; end if;
  if exists(select 1 from jsonb_array_elements_text(p->'modules') m where m not in ('property','rent','utilities','expenses','documents','tenant_portal')) then raise exception 'Invalid module'; end if;
  if not (p->'modules' ? 'property') then raise exception 'Property module is required'; end if;
  update public.pm_workspaces set display_name=left(p->>'name',140),slug=lower(p->>'slug'),accent=p->>'accent',contact_email=left(coalesce(p->>'email',''),254),contact_phone=left(coalesce(p->>'phone',''),40),modules=array(select jsonb_array_elements_text(p->'modules')) where organisation_id=p_org;
 elsif p_action in ('site','archive_site','unit','archive_unit','tenant','tenancy','end_tenancy','portal_link','maintenance') then
  if r not in ('owner','manager') then raise exception 'Property manager permission required'; end if;
  if p_action='site' then
   if nullif(p->>'id','') is null then
    insert into public.business_sites(organisation_id,name,address,property_type,reference,manager_name) values(p_org,p->>'name',coalesce(p->>'address',''),coalesce(p->>'type','Residential'),coalesce(p->>'reference',''),coalesce(p->>'manager','')) returning id into v_id;
   else
    update public.business_sites set name=p->>'name',address=coalesce(p->>'address',''),property_type=coalesce(p->>'type','Residential'),reference=coalesce(p->>'reference',''),manager_name=coalesce(p->>'manager','') where organisation_id=p_org and id=(p->>'id')::uuid returning id into v_id;
   end if;
  elsif p_action='archive_site' then
   if exists(select 1 from public.pm_tenancies t join public.pm_units u on u.id=t.unit_id where u.site_id=(p->>'id')::uuid and t.organisation_id=p_org and (t.ends_on is null or t.ends_on>=current_date)) then raise exception 'End active tenancies before archiving'; end if;
   update public.business_sites set archived_at=now() where id=(p->>'id')::uuid and organisation_id=p_org returning id into v_id;
  elsif p_action='unit' then
   if nullif(p->>'id','') is null then
    insert into public.pm_units(organisation_id,site_id,name,unit_type,asking_rent_cents) values(p_org,(p->>'siteId')::uuid,p->>'name',coalesce(p->>'type','Residential'),coalesce((p->>'rentCents')::bigint,0)) returning id into v_id;
   else
    update public.pm_units set name=p->>'name',unit_type=coalesce(p->>'type','Residential'),asking_rent_cents=coalesce((p->>'rentCents')::bigint,0) where organisation_id=p_org and id=(p->>'id')::uuid returning id into v_id;
   end if;
  elsif p_action='archive_unit' then
   perform 1 from public.pm_units where id=(p->>'id')::uuid and organisation_id=p_org for update;
   if exists(select 1 from public.pm_tenancies where unit_id=(p->>'id')::uuid and organisation_id=p_org and (ends_on is null or ends_on>=current_date)) then raise exception 'End active tenancies before archiving'; end if;
   update public.pm_units set archived_at=now() where id=(p->>'id')::uuid and organisation_id=p_org returning id into v_id;
  elsif p_action='tenant' then
   if nullif(p->>'id','') is null then
    insert into public.pm_tenants(organisation_id,name,email,phone,emergency_contact,notes,status) values(p_org,p->>'name',coalesce(p->>'email',''),coalesce(p->>'phone',''),coalesce(p->>'emergencyContact',''),left(coalesce(p->>'notes',''),1000),coalesce(p->>'status','prospective')) returning id into v_id;
   else
    update public.pm_tenants set name=p->>'name',email=coalesce(p->>'email',''),phone=coalesce(p->>'phone',''),emergency_contact=coalesce(p->>'emergencyContact',''),notes=left(coalesce(p->>'notes',''),1000),status=coalesce(p->>'status','active') where id=(p->>'id')::uuid and organisation_id=p_org returning id into v_id;
   end if;
  elsif p_action='tenancy' then
   select * into v_unit from public.pm_units where id=(p->>'unitId')::uuid and organisation_id=p_org and archived_at is null for update;
   if v_unit.id is null then raise exception 'Unit unavailable'; end if;
   if not exists(select 1 from public.business_sites where id=v_unit.site_id and archived_at is null) then raise exception 'Property archived'; end if;
   v_date:=(p->>'startsOn')::date; v_end:=nullif(p->>'endsOn','')::date;
   if exists(select 1 from public.pm_tenancies where organisation_id=p_org and unit_id=v_unit.id and daterange(starts_on,ends_on,'[]') && daterange(v_date,v_end,'[]')) then raise exception 'The unit has an overlapping tenancy'; end if;
   insert into public.pm_tenancies(organisation_id,unit_id,tenant_id,starts_on,ends_on,lease_ends_on,rent_cents,due_day) values(p_org,v_unit.id,(p->>'tenantId')::uuid,v_date,v_end,nullif(p->>'leaseEndsOn','')::date,(p->>'rentCents')::bigint,(p->>'dueDay')::int) returning id into v_id;
   update public.pm_tenants set status='active' where id=(p->>'tenantId')::uuid and organisation_id=p_org;
  elsif p_action='end_tenancy' then
   select * into v_t from public.pm_tenancies where id=(p->>'id')::uuid and organisation_id=p_org for update;
   if v_t.id is null or v_t.ends_on is not null then raise exception 'End date already recorded or tenancy unavailable'; end if;
   update public.pm_tenancies set ends_on=(p->>'endsOn')::date where id=v_t.id returning id into v_id;
  elsif p_action='portal_link' then
   if r<>'owner' or not public.pm_enabled(p_org,'tenant_portal') then raise exception 'Owner and tenant portal activation required'; end if;
   if (p->>'confirm')::boolean is distinct from true then raise exception 'Confirm tenant access'; end if;
   select id into v_uid from auth.users where lower(email)=lower(trim(p->>'email')) and email_confirmed_at is not null;
   if v_uid is null then raise exception 'The tenant must first sign in and verify this email'; end if;
   update public.pm_tenants set user_id=v_uid where id=(p->>'tenantId')::uuid and organisation_id=p_org returning id into v_id;
  elsif p_action='maintenance' then
   select * into v_t from public.pm_tenancies where id=nullif(p->>'tenancyId','')::uuid and organisation_id=p_org;
   select * into v_unit from public.pm_units where id=(p->>'unitId')::uuid and organisation_id=p_org;
   if v_unit.id is null or (nullif(p->>'tenancyId','') is not null and v_t.id is null) or (v_t.id is not null and v_t.unit_id<>v_unit.id) then raise exception 'Unit/tenancy unavailable'; end if;
   v_id:=public.business_create_request(p_org,v_unit.site_id,p->>'title',p->>'description',coalesce(p->>'category','General'),coalesce(p->>'priority','planned'),coalesce(p->>'coordination','self_managed'),null::timestamptz,null::numeric);
   update public.business_requests set unit_id=v_unit.id,tenancy_id=v_t.id where id=v_id;
  end if;
 elsif p_action in ('monthly_rent','ledger','reverse','meter','reading','post_reading','expense','void_expense') then
  if r not in ('owner','manager','finance') then raise exception 'Finance permission required'; end if;
  if (p->>'confirm')::boolean is distinct from true then raise exception 'Explicit financial confirmation required'; end if;
  if p_action in ('monthly_rent','ledger','reverse') and not public.pm_enabled(p_org,'rent') then raise exception 'Rental module inactive'; end if;
  if p_action in ('meter','reading','post_reading') and not public.pm_enabled(p_org,'utilities') then raise exception 'Utility module inactive'; end if;
  if p_action in ('expense','void_expense') and not public.pm_enabled(p_org,'expenses') then raise exception 'Expense module inactive'; end if;
  if p_action='monthly_rent' then
   v_date:=date_trunc('month',(p->>'month')::date)::date;
   for v_t in select * from public.pm_tenancies where organisation_id=p_org and starts_on<=v_date+interval '1 month'-interval '1 day' and (ends_on is null or ends_on>=v_date) loop
    -- Full agreed monthly charge. Partial months require an explicit auditable credit.
    insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,due_on,description,source_key,actor_id)
     select p_org,v_t.id,'rent',v_t.rent_cents,v_date,v_date+(v_t.due_day-1), 'Monthly rent '||to_char(v_date,'YYYY-MM'), 'rent:'||v_t.id||':'||to_char(v_date,'YYYY-MM'),auth.uid() where v_t.rent_cents>0 on conflict(organisation_id,source_key) do nothing;
    if found then v_count:=v_count+1; end if;
   end loop;
  elsif p_action='ledger' then
   v_status:=p->>'kind'; v_amount:=(p->>'amountCents')::bigint;
   if v_status not in ('charge','payment','credit','deposit','deposit_refund') or v_amount<=0 then raise exception 'Invalid ledger amount or type'; end if;
   if v_status in ('payment','credit','deposit_refund') then v_amount:=-v_amount; end if;
   insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,due_on,description,reference,source_key,actor_id)
    values(p_org,(p->>'tenancyId')::uuid,v_status,v_amount,(p->>'date')::date,nullif(p->>'dueOn','')::date,left(p->>'description',500),left(coalesce(p->>'reference',''),140),'manual:'||(p->>'key'),auth.uid()) on conflict(organisation_id,source_key) do nothing returning id into v_id;
  elsif p_action='reverse' then
   select * into v_l from public.pm_ledger where id=(p->>'id')::uuid and organisation_id=p_org for update;
   if v_l.id is null or v_l.kind='reversal' then raise exception 'Entry unavailable'; end if;
   if length(trim(coalesce(p->>'reason','')))<5 then raise exception 'Give a correction reason'; end if;
   insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,description,source_key,reverses_id,actor_id)
    values(p_org,v_l.tenancy_id,'reversal',-v_l.amount_cents,current_date,left('Reversal: '||(p->>'reason'),500),'reversal:'||v_l.id,v_l.id,auth.uid()) on conflict do nothing returning id into v_id;
  elsif p_action='meter' then
   insert into public.pm_meters(organisation_id,unit_id,name,kind,tariff_cents,fixed_cents,initial_reading,installed_on) values(p_org,(p->>'unitId')::uuid,left(p->>'name',100),p->>'kind',(p->>'tariffCents')::numeric,coalesce((p->>'fixedCents')::bigint,0),(p->>'initial')::numeric,(p->>'date')::date) returning id into v_id;
  elsif p_action='reading' then
   select * into v_meter from public.pm_meters where id=(p->>'meterId')::uuid and organisation_id=p_org for update;
   if v_meter.id is null then raise exception 'Meter unavailable'; end if;
   select * into v_t from public.pm_tenancies where id=(p->>'tenancyId')::uuid and organisation_id=p_org and unit_id=v_meter.unit_id;
   v_date:=(p->>'date')::date;
   if v_t.id is null or v_date<v_t.starts_on or (v_t.ends_on is not null and v_date>v_t.ends_on) then raise exception 'Reading must belong to this unit and tenancy period'; end if;
   select * into v_read from public.pm_readings where organisation_id=p_org and meter_id=v_meter.id order by reading_on desc limit 1;
   if v_date<=coalesce(v_read.reading_on,v_meter.installed_on) then raise exception 'Reading date must follow the previous reading'; end if;
   v_previous:=coalesce(v_read.current_value,v_meter.initial_reading);
   v_consumption:=(p->>'current')::numeric-v_previous;
   if v_consumption<0 then raise exception 'Negative consumption. Register a replacement meter with its opening reading instead'; end if;
   insert into public.pm_readings(organisation_id,meter_id,tenancy_id,reading_on,previous,current_value,consumption,tariff_cents,fixed_cents,amount_cents,actor_id)
    values(p_org,v_meter.id,v_t.id,v_date,v_previous,(p->>'current')::numeric,v_consumption,v_meter.tariff_cents,v_meter.fixed_cents,round(v_consumption*v_meter.tariff_cents)+v_meter.fixed_cents,auth.uid()) returning id into v_id;
  elsif p_action='post_reading' then
   if not public.pm_enabled(p_org,'rent') then raise exception 'Rental module inactive'; end if;
   select * into v_read from public.pm_readings where id=(p->>'id')::uuid and organisation_id=p_org for update;
   if v_read.id is null or v_read.ledger_id is not null or v_read.amount_cents<=0 then raise exception 'Reading already billed, zero charge, or unavailable'; end if;
   insert into public.pm_ledger(organisation_id,tenancy_id,kind,amount_cents,effective_on,due_on,description,source_key,actor_id) values(p_org,v_read.tenancy_id,'utility',v_read.amount_cents,v_read.reading_on,v_read.reading_on,'Approved utility charge','utility:'||v_read.id,auth.uid()) returning id into v_id;
   update public.pm_readings set ledger_id=v_id where id=v_read.id;
  elsif p_action='expense' then
   v_amount:=(p->>'amountCents')::bigint; v_site:=(p->>'siteId')::uuid;
   if nullif(p->>'requestId','') is not null then
    select site_id,round(invoice_cost*100)::bigint into v_site,v_amount from public.business_requests where id=(p->>'requestId')::uuid and organisation_id=p_org and status in ('completed','closed');
    if v_site is null or v_amount is null then raise exception 'Completed request with recorded invoice required'; end if;
   end if;
   if nullif(p->>'unitId','') is not null and not exists(select 1 from public.pm_units where id=(p->>'unitId')::uuid and organisation_id=p_org and site_id=v_site) then raise exception 'Unit is not at this property'; end if;
   insert into public.pm_expenses(organisation_id,site_id,unit_id,request_id,category,description,amount_cents,effective_on,reference,source_key,actor_id)
    values(p_org,v_site,nullif(p->>'unitId','')::uuid,nullif(p->>'requestId','')::uuid,left(p->>'category',80),left(p->>'description',500),v_amount,(p->>'date')::date,left(coalesce(p->>'reference',''),140),coalesce(nullif(p->>'requestId',''),'manual:'||(p->>'key')),auth.uid()) on conflict do nothing returning id into v_id;
  elsif p_action='void_expense' then
   if length(trim(coalesce(p->>'reason','')))<5 then raise exception 'Give a correction reason'; end if;
   update public.pm_expenses set voided_at=now() where id=(p->>'id')::uuid and organisation_id=p_org and voided_at is null returning id into v_id;
  end if;
 else raise exception 'Unsupported property action'; end if;
 if p_action in ('site','unit','tenant','archive_site','archive_unit','end_tenancy','portal_link') and v_id is null then raise exception 'Record unavailable'; end if;
 insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail) values(p_org,auth.uid(),p_action,v_id,left(coalesce(p->>'reason',p->>'description',p->>'name','Property workspace updated'),500));
 return jsonb_build_object('ok',true,'id',v_id,'count',v_count);
end $$;

-- Provision only for the existing authenticated SCP administrator endpoint.
create function public.pm_provision(p_name text,p_email text,p_slug text,p_note text default '') returns uuid
language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_owner uuid; v_org uuid;
begin
 select id into v_owner from auth.users where lower(email)=lower(trim(p_email)) and email_confirmed_at is not null;
 if v_owner is null then raise exception 'Owner must first sign in with a verified email'; end if;
 insert into public.business_organisations(name,industry) values(p_name,'Property management') returning id into v_org;
 insert into public.business_memberships(organisation_id,user_id,role) values(v_org,v_owner,'owner');
 insert into public.pm_workspaces(organisation_id,slug,display_name,agreement_note) values(v_org,p_slug,p_name,left(p_note,2000));
 return v_org;
end $$;
revoke all on function public.pm_provision(text,text,text,text) from public,anon,authenticated;
grant execute on function public.pm_provision(text,text,text,text) to service_role;
revoke all on function public.pm_enabled(uuid,text),public.pm_staff(uuid),public.pm_owns_tenancy(uuid,uuid),public.pm_mutate(uuid,text,jsonb) from public,anon;
grant execute on function public.pm_enabled(uuid,text),public.pm_staff(uuid),public.pm_owns_tenancy(uuid,uuid),public.pm_mutate(uuid,text,jsonb) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('property-private','property-private',false,8388608,array['application/pdf','image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
-- Storage has no client policies. A server endpoint checks metadata RLS before signing a 60-second URL.
;
drop policy pm_tenant_requests_read on public.business_requests;
drop policy pm_tenants_read on public.pm_tenants;
create policy pm_tenants_read on public.pm_tenants for select to authenticated using(public.pm_staff(organisation_id));
create function public.pm_tenant_member(p_org uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select public.pm_enabled(p_org,'tenant_portal') and exists(select 1 from public.pm_tenants where organisation_id=p_org and user_id=auth.uid())
$$;
drop policy pm_workspace_read on public.pm_workspaces;
create policy pm_workspace_read on public.pm_workspaces for select to authenticated using(public.business_role(organisation_id) is not null or public.pm_tenant_member(organisation_id));
create function public.pm_tenant_snapshot(p_org uuid) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
 if auth.uid() is null or not public.pm_tenant_member(p_org) then raise exception 'Tenant portal unavailable'; end if;
 select jsonb_build_object(
  'workspace',(select jsonb_build_object('name',display_name,'accent',accent,'email',contact_email,'phone',contact_phone,'modules',modules) from public.pm_workspaces where organisation_id=p_org),
  'tenancies',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'unit_id',t.unit_id,'starts_on',t.starts_on,'ends_on',t.ends_on,'rent_cents',t.rent_cents,'due_day',t.due_day,'lease_ends_on',t.lease_ends_on,'unit_name',u.name)) from public.pm_tenancies t join public.pm_units u on u.id=t.unit_id where t.organisation_id=p_org and public.pm_owns_tenancy(p_org,t.id)),'[]'::jsonb),
  'ledger',case when public.pm_enabled(p_org,'rent') then coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'tenancy_id',l.tenancy_id,'kind',l.kind,'amount_cents',l.amount_cents,'effective_on',l.effective_on,'due_on',l.due_on,'description',l.description,'reference',l.reference,'reverses_id',l.reverses_id)) from public.pm_ledger l where l.organisation_id=p_org and public.pm_owns_tenancy(p_org,l.tenancy_id)),'[]'::jsonb) else '[]'::jsonb end,
  'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'tenancy_id',r.tenancy_id,'title',r.title,'status',r.status,'priority',r.priority,'created_at',r.created_at)) from public.business_requests r where r.organisation_id=p_org and public.pm_owns_tenancy(p_org,r.tenancy_id)),'[]'::jsonb),
  'documents',case when public.pm_enabled(p_org,'documents') then coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'label',d.label)) from public.pm_documents d where d.organisation_id=p_org and d.tenant_visible and public.pm_owns_tenancy(p_org,d.tenancy_id)),'[]'::jsonb) else '[]'::jsonb end
 ) into result;
 return result;
end $$;
revoke all on function public.pm_tenant_member(uuid),public.pm_tenant_snapshot(uuid) from public,anon;
grant execute on function public.pm_tenant_member(uuid),public.pm_tenant_snapshot(uuid) to authenticated;
;
-- Commercial agreements are visible to staff only, never tenant accounts.
drop policy pm_workspace_read on public.pm_workspaces;
create policy pm_workspace_read on public.pm_workspaces for select to authenticated using(public.business_role(organisation_id) is not null);
alter table public.pm_workspaces add column logo_id uuid references public.pm_documents(id);
create function public.pm_brand(p_org uuid) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if public.business_role(p_org) is null and not public.pm_tenant_member(p_org) then raise exception 'Workspace unavailable'; end if;
 return (select jsonb_build_object('display_name',display_name,'contact_email',contact_email,'contact_phone',contact_phone,'accent',accent,'modules',modules,'logo_id',logo_id) from public.pm_workspaces where organisation_id=p_org);
end $$;
create function public.pm_set_logo(p_org uuid,p_document uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if coalesce(public.business_role(p_org),'')<>'owner' or not public.pm_enabled(p_org,'documents') then raise exception 'Owner and documents module required';end if;
 if not exists(select 1 from public.pm_documents where id=p_document and organisation_id=p_org and mime_type like 'image/%')then raise exception 'Choose an image uploaded to this workspace';end if;
 update public.pm_workspaces set logo_id=p_document where organisation_id=p_org;
 insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail) values(p_org,auth.uid(),'logo_updated',p_document,'Workspace logo changed');
end $$;
revoke all on function public.pm_brand(uuid),public.pm_set_logo(uuid,uuid) from public,anon;
grant execute on function public.pm_brand(uuid),public.pm_set_logo(uuid,uuid) to authenticated;
-- Numeric and relation invariants remain protected even if a future endpoint is added.
create function public.pm_validate_request_context() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.unit_id is not null and not exists(select 1 from public.pm_units where id=new.unit_id and organisation_id=new.organisation_id and site_id=new.site_id) then raise exception 'Unit is not at this property';end if;
 if new.tenancy_id is not null and not exists(select 1 from public.pm_tenancies where id=new.tenancy_id and organisation_id=new.organisation_id and unit_id=new.unit_id) then raise exception 'Tenancy does not belong to this unit';end if;
 return new;
end $$;
create trigger pm_request_context before insert or update of site_id,unit_id,tenancy_id on public.business_requests for each row execute function public.pm_validate_request_context();
revoke all on function public.pm_validate_request_context() from public,anon,authenticated;
-- Index relation keys for private portfolio queries and referential integrity checks.
create index pm_units_site_idx on public.pm_units(site_id,organisation_id);
create index pm_tenants_user_idx on public.pm_tenants(user_id,organisation_id);
create index pm_tenancies_tenant_idx on public.pm_tenancies(tenant_id,organisation_id);
create index pm_meters_unit_idx on public.pm_meters(unit_id,organisation_id);
create index pm_readings_meter_idx on public.pm_readings(meter_id,reading_on desc);
create index pm_documents_tenancy_idx on public.pm_documents(tenancy_id,organisation_id);
create index pm_expenses_site_idx on public.pm_expenses(site_id,effective_on);
create index pm_audit_org_idx on public.pm_audit(organisation_id,created_at);
;
create table public.pm_import_runs(organisation_id uuid not null references public.pm_workspaces(organisation_id),batch_key text not null,actor_id uuid not null references auth.users(id),created_at timestamptz not null default now(),primary key(organisation_id,batch_key));
alter table public.pm_import_runs enable row level security;
revoke all on public.pm_import_runs from anon,authenticated;
create function public.pm_import(p_org uuid,p_key text,p_rows jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare item jsonb; v_site uuid;v_unit uuid;v_tenant uuid;v_tenancy uuid;v_count int:=0;v_existing int;
begin
 if coalesce(public.business_role(p_org),'') not in ('owner','manager') or not public.pm_enabled(p_org) then raise exception 'Property manager permission required';end if;
 if length(p_key)<>64 or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 100 then raise exception 'Import must contain 1 to 100 rows';end if;
 perform pg_advisory_xact_lock(hashtext('pm-import:'||p_org::text));
 if exists(select 1 from public.pm_import_runs where organisation_id=p_org and batch_key=p_key)then return jsonb_build_object('ok',true,'count',0,'alreadyImported',true);end if;
 for item in select * from jsonb_array_elements(p_rows) loop
  if length(trim(coalesce(item->>'property','')))<2 or length(trim(coalesce(item->>'unit','')))<1 then raise exception 'Property and unit names are required';end if;
  select count(*) into v_existing from public.business_sites where organisation_id=p_org and name=item->>'property' and archived_at is null;
  if v_existing>1 then raise exception 'Ambiguous property name; use the forms to resolve duplicate properties';end if;
  select id into v_site from public.business_sites where organisation_id=p_org and name=item->>'property' and archived_at is null;
  if v_site is null then v_site:=(public.pm_mutate(p_org,'site',jsonb_build_object('name',item->>'property','address',coalesce(item->>'address','')))->>'id')::uuid;end if;
  select id into v_unit from public.pm_units where organisation_id=p_org and site_id=v_site and name=item->>'unit' and archived_at is null for update;
  if v_unit is null then v_unit:=(public.pm_mutate(p_org,'unit',jsonb_build_object('siteId',v_site,'name',item->>'unit','rentCents',item->>'rentCents'))->>'id')::uuid;end if;
  if length(trim(coalesce(item->>'tenant','')))>0 then
   if nullif(item->>'start','') is null then raise exception 'Occupancy start is required for a tenant import';end if;
   select id into v_tenant from public.pm_tenants where organisation_id=p_org and name=item->>'tenant' and lower(email)=lower(coalesce(item->>'email','')) order by created_at limit 1;
   if v_tenant is null then v_tenant:=(public.pm_mutate(p_org,'tenant',jsonb_build_object('name',item->>'tenant','email',coalesce(item->>'email',''),'phone',coalesce(item->>'phone','')))->>'id')::uuid;end if;
   if not exists(select 1 from public.pm_tenancies where organisation_id=p_org and unit_id=v_unit and tenant_id=v_tenant and starts_on=(item->>'start')::date)then
    perform public.pm_mutate(p_org,'tenancy',jsonb_build_object('unitId',v_unit,'tenantId',v_tenant,'startsOn',item->>'start','leaseEndsOn',coalesce(item->>'lease_end',''),'rentCents',item->>'rentCents','dueDay',coalesce(item->>'due_day','1')));
   end if;
  end if;
  v_count:=v_count+1;
 end loop;
 insert into public.pm_import_runs values(p_org,p_key,auth.uid(),now());
 insert into public.pm_audit(organisation_id,actor_id,action,detail)values(p_org,auth.uid(),'portfolio_import',v_count||' property/unit rows processed');
 return jsonb_build_object('ok',true,'count',v_count);
end $$;
revoke all on function public.pm_import(uuid,text,jsonb) from public,anon;
grant execute on function public.pm_import(uuid,text,jsonb) to authenticated;
;
create function public.pm_check_ledger() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_sum bigint;v_kind text;
begin
 perform 1 from public.pm_tenancies where id=new.tenancy_id and organisation_id=new.organisation_id for update;
 if new.kind='reversal' then
  select kind into v_kind from public.pm_ledger where id=new.reverses_id and organisation_id=new.organisation_id and tenancy_id=new.tenancy_id;
  if v_kind is null then raise exception 'Reversal original unavailable';end if;
 else v_kind:=new.kind;end if;
 if v_kind in ('deposit','deposit_refund') then
  select coalesce(sum(l.amount_cents),0) into v_sum from public.pm_ledger l left join public.pm_ledger original on original.id=l.reverses_id
   where l.organisation_id=new.organisation_id and l.tenancy_id=new.tenancy_id and (l.kind in ('deposit','deposit_refund') or (l.kind='reversal' and original.kind in ('deposit','deposit_refund')));
  if v_sum+new.amount_cents<0 then raise exception 'Deposit refund or correction exceeds the recorded deposit held';end if;
 end if;
 return new;
end $$;
create trigger pm_ledger_check before insert on public.pm_ledger for each row execute function public.pm_check_ledger();
revoke all on function public.pm_check_ledger() from public,anon,authenticated;
create function public.pm_check_tenancy() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_site uuid;
begin
 select site_id into v_site from public.pm_units where id=new.unit_id and organisation_id=new.organisation_id and archived_at is null for update;
 if v_site is null then raise exception 'Unit unavailable';end if;
 perform 1 from public.business_sites where id=v_site and organisation_id=new.organisation_id and archived_at is null for update;
 if not found then raise exception 'Property archived';end if;
 if exists(select 1 from public.pm_tenancies where id<>new.id and organisation_id=new.organisation_id and unit_id=new.unit_id and daterange(starts_on,ends_on,'[]')&&daterange(new.starts_on,new.ends_on,'[]'))then raise exception 'The unit has an overlapping tenancy';end if;
 return new;
end $$;
create trigger pm_tenancy_check before insert or update on public.pm_tenancies for each row execute function public.pm_check_tenancy();
revoke all on function public.pm_check_tenancy() from public,anon,authenticated;
;

alter table public.pm_units add check(asking_rent_cents<=99999999999);
alter table public.pm_tenancies add check(rent_cents<=99999999999);
alter table public.pm_ledger add check(abs(amount_cents)<=99999999999);
alter table public.pm_readings add check(amount_cents<=99999999999);
alter table public.pm_expenses add check(amount_cents<=99999999999);
create table public.pm_notices(id uuid primary key default gen_random_uuid(),organisation_id uuid not null references public.pm_workspaces(organisation_id),tenancy_id uuid not null,body text not null check(length(trim(body)) between 5 and 2000),actor_id uuid not null references auth.users(id),created_at timestamptz not null default now(),foreign key(tenancy_id,organisation_id) references public.pm_tenancies(id,organisation_id));
alter table public.pm_notices enable row level security;
revoke all on public.pm_notices from anon,authenticated;
grant select on public.pm_notices to authenticated;
create policy pm_notice_read on public.pm_notices for select to authenticated using(public.pm_enabled(organisation_id,'tenant_portal') and (public.pm_staff(organisation_id) or public.pm_owns_tenancy(organisation_id,tenancy_id)));
create function public.pm_publish_notice(p_org uuid,p_tenancy uuid,p_body text)returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if coalesce(public.business_role(p_org),'') not in ('owner','manager') or not public.pm_enabled(p_org,'tenant_portal')then raise exception 'Tenant portal manager permission required';end if;
 insert into public.pm_notices(organisation_id,tenancy_id,body,actor_id)values(p_org,p_tenancy,left(p_body,2000),auth.uid());
 insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail)values(p_org,auth.uid(),'tenant_notice',p_tenancy,'Portal notice published');
end $$;
create function public.pm_update_contact(p_org uuid,p_phone text,p_email text)returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not public.pm_tenant_member(p_org)then raise exception 'Tenant portal access required';end if;
 update public.pm_tenants set phone=left(p_phone,40),email=left(p_email,254) where organisation_id=p_org and user_id=auth.uid();
 insert into public.pm_audit(organisation_id,actor_id,action,detail)values(p_org,auth.uid(),'tenant_contact_updated','Tenant updated their contact information');
end $$;
revoke all on function public.pm_publish_notice(uuid,uuid,text),public.pm_update_contact(uuid,text,text) from public,anon;
grant execute on function public.pm_publish_notice(uuid,uuid,text),public.pm_update_contact(uuid,text,text) to authenticated;
create index pm_notices_tenancy_idx on public.pm_notices(tenancy_id,organisation_id);
