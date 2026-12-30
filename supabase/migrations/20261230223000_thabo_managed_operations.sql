-- Explicit separately-scoped real property pilot; nothing is activated here.
begin;
alter table public.pm_thabo_rent_pilot_grants add column workspace_action_scopes text[] not null default '{}'
 check(workspace_action_scopes <@ array['managed_tenant','managed_phone','managed_unit','managed_occupancy','managed_maintenance','managed_status','managed_priority','managed_expense','managed_renewal','managed_reading','managed_bill','managed_quote','managed_move']::text[]);
create table public.pm_thabo_managed_actions(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null references public.pm_workspaces(organisation_id),
 actor_id uuid not null references auth.users(id),action text not null,inputs jsonb not null,snapshot jsonb not null,
 action_date date not null,created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '10 minutes',
 cancelled_at timestamptz,completed_at timestamptz,result jsonb,
 check((completed_at is null)=(result is null)),check(cancelled_at is null or completed_at is null)
);
alter table public.pm_thabo_managed_actions enable row level security;
revoke all on public.pm_thabo_managed_actions from public,anon,authenticated,service_role;
create index pm_thabo_managed_actor on public.pm_thabo_managed_actions(organisation_id,actor_id,created_at);

create function public.pm_thabo_managed_scope(p_org uuid,p_action text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.pm_thabo_require_rent_pilot(p_org);
 perform 1 from public.business_memberships where organisation_id=p_org and user_id=auth.uid() and role='owner' for share;
 if not found then raise exception 'Extended property actions require owner permission';end if;
 perform 1 from public.pm_workspaces where organisation_id=p_org and 'property'=any(modules)
  and (p_action<>'managed_expense' or 'expenses'=any(modules)) and (p_action not in ('managed_reading','managed_bill') or 'utilities'=any(modules)) and (p_action<>'managed_bill' or 'rent'=any(modules)) for share;
 if not found then raise exception 'Required property module is inactive';end if;
 perform 1 from public.pm_thabo_rent_pilot_grants where organisation_id=p_org and actor_id=auth.uid() and enabled and expires_at>now()
 and test_tenancy_id is not null and p_action=any(workspace_action_scopes) for share;
 if not found then raise exception 'This property action is not enabled in the extended pilot';end if;
end $$;

create function public.pm_thabo_managed_snapshot(p_org uuid,p_action text,p jsonb,p_date date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_tenant public.pm_tenants%rowtype;v_unit public.pm_units%rowtype;v_site public.business_sites%rowtype;v_lease public.pm_tenancies%rowtype;
 v_dest public.pm_units%rowtype;v_destsite public.business_sites%rowtype;v_move date;v_due int;v_request public.business_requests%rowtype;v_meter public.pm_meters%rowtype;v_read public.pm_readings%rowtype;v_quote public.business_quotes%rowtype;v_previous numeric;v_current numeric;v_usage numeric;v_expected bigint;v_quote_hash text;v_other int;v_name text;v_value text;v_amount bigint;v_months int;v_end date;v_hash text;v_summary jsonb;v_label text;
begin
 perform public.pm_thabo_managed_scope(p_org,p_action);
 if jsonb_typeof(p) is distinct from 'object' or p_date is distinct from (now() at time zone 'Africa/Johannesburg')::date then raise exception 'Invalid property action or date';end if;
 case p_action
 when 'managed_tenant' then
  if (p-'name')<>'{}'::jsonb or jsonb_typeof(p->'name') is distinct from 'string' then raise exception 'Invalid property action details';end if;
  v_name:=btrim(p->>'name');
  if v_name !~ '^[[:alpha:]][[:alpha:] ._-]{2,99}$' or exists(select 1 from public.pm_tenants where organisation_id=p_org and lower(btrim(name))=lower(v_name)) then raise exception 'Tenant name unavailable or already registered';end if;
  v_label:='Register prospective tenant';v_summary:=jsonb_build_array('Tenant: '||v_name,'Prospective only; no lease, contact information, portal access or invitation.');
 when 'managed_phone' then
  if (p-array['tenantId','phone'])<>'{}'::jsonb or jsonb_typeof(p->'phone') is distinct from 'string' or jsonb_typeof(p->'tenantId') is distinct from 'string' then raise exception 'Invalid property action details';end if;
  v_value:=p->>'phone';
  if v_value !~ '^[+]?[0-9][0-9 ()-]{7,22}$' or regexp_replace(v_value,'[^0-9]','','g') !~ '^(0[0-9]{9}|27[0-9]{9})$' then raise exception 'Enter a complete South African contact number';end if;
  select * into v_tenant from public.pm_tenants where organisation_id=p_org and id=(p->>'tenantId')::uuid for update;
  if not found or coalesce(v_tenant.phone,'')=v_value then raise exception 'Tenant unavailable or contact already matches';end if;
  v_hash:=md5(to_jsonb(v_tenant)::text);v_label:='Update tenant contact number';v_summary:=jsonb_build_array('Tenant: '||v_tenant.name,'Previous number: '||coalesce(nullif(v_tenant.phone,''),'Not recorded'),'New number: '||v_value,'Only the contact number changes; no account link or message.');
 when 'managed_unit','managed_expense' then
  if jsonb_typeof(p->'siteId') is distinct from 'string' then raise exception 'Invalid property action details';end if;
  select * into v_site from public.business_sites where organisation_id=p_org and id=(p->>'siteId')::uuid and archived_at is null for share;
  if not found then raise exception 'Active property unavailable';end if;
  v_hash:=md5(to_jsonb(v_site)::text);
  if p_action='managed_unit' then
   if (p-array['siteId','name','occupancyStatus','rentCents'])<>'{}'::jsonb or jsonb_typeof(p->'name') is distinct from 'string' or jsonb_typeof(p->'occupancyStatus') is distinct from 'string' or jsonb_typeof(p->'rentCents') is distinct from 'number' or (p->>'rentCents') !~ '^[0-9]{1,8}$' then raise exception 'Invalid property action details';end if;
   v_name:=btrim(p->>'name');v_value:=p->>'occupancyStatus';v_amount:=(p->>'rentCents')::bigint;
   if length(v_name) not between 1 and 120 or v_value not in ('occupied','vacant') or v_amount>10000000 or exists(select 1 from public.pm_units where organisation_id=p_org and site_id=v_site.id and lower(btrim(name))=lower(v_name)) then raise exception 'Unit details invalid or name already exists';end if;
   v_label:='Register rental unit';v_summary:=jsonb_build_array('Property: '||v_site.name,'Unit: '||v_name,'Residential · '||v_value,'Monthly asking rent: R'||to_char(v_amount::numeric/100,'FM999999990.00'),'No tenancy or tenant account created.');
  else
   if (p-array['siteId','description','amountCents'])<>'{}'::jsonb or jsonb_typeof(p->'description') is distinct from 'string' or jsonb_typeof(p->'amountCents') is distinct from 'number' or (p->>'amountCents') !~ '^[0-9]{1,8}$' then raise exception 'Invalid property action details';end if;
   v_name:=btrim(p->>'description');v_amount:=(p->>'amountCents')::bigint;
   if length(v_name) not between 3 and 160 or v_amount not between 1 and 10000000 or exists(select 1 from public.pm_expenses where organisation_id=p_org and site_id=v_site.id and effective_on=p_date and amount_cents=v_amount and lower(btrim(description))=lower(v_name) and voided_at is null) then raise exception 'Expense details invalid or matching expense already recorded';end if;
   v_label:='Record incurred expense';v_summary:=jsonb_build_array('Property: '||v_site.name,'Expense: '||v_name,'General category · '||p_date,'Amount: R'||to_char(v_amount::numeric/100,'FM999999990.00'),'Accounting record only; no payment initiated.');
  end if;
 when 'managed_occupancy' then
  if (p-array['unitId','occupancyStatus'])<>'{}'::jsonb or jsonb_typeof(p->'unitId') is distinct from 'string' or jsonb_typeof(p->'occupancyStatus') is distinct from 'string' or p->>'occupancyStatus' not in ('occupied','vacant') then raise exception 'Invalid property action details';end if;
  v_value:=p->>'occupancyStatus';
  select * into v_unit from public.pm_units where organisation_id=p_org and id=(p->>'unitId')::uuid and archived_at is null for update;
  if not found then raise exception 'Active unit unavailable';end if;
  select * into v_site from public.business_sites where organisation_id=p_org and id=v_unit.site_id and archived_at is null for share;
  if not found then raise exception 'Active property unavailable';end if;
  if exists(select 1 from public.pm_tenancies where organisation_id=p_org and unit_id=v_unit.id and starts_on<=p_date and (ends_on is null or ends_on>=p_date)) then raise exception 'Unit has an active tenancy; review the lease before changing occupancy';end if;
  if v_unit.occupancy_status=v_value then raise exception 'Unit occupancy already matches';end if;
  v_hash:=md5(to_jsonb(v_unit)::text||to_jsonb(v_site)::text);v_label:='Change physical occupancy';
  v_summary:=jsonb_build_array('Property: '||v_site.name,'Unit: '||v_unit.name,v_unit.occupancy_status||' → '||v_value,'No active tenancy; no lease or ledger records change.');
 when 'managed_maintenance','managed_renewal','managed_move' then
  if jsonb_typeof(p->'tenancyId') is distinct from 'string' then raise exception 'Invalid property action details';end if;
  select * into v_lease from public.pm_tenancies where organisation_id=p_org and id=(p->>'tenancyId')::uuid and starts_on<=p_date and (ends_on is null or ends_on>=p_date) for update;
  if not found then raise exception 'Active tenancy unavailable';end if;
  select * into v_tenant from public.pm_tenants where organisation_id=p_org and id=v_lease.tenant_id for share;
  select * into v_unit from public.pm_units where organisation_id=p_org and id=v_lease.unit_id and archived_at is null for share;
  select * into v_site from public.business_sites where organisation_id=p_org and id=v_unit.site_id and archived_at is null for share;
  if v_tenant.id is null or v_unit.id is null or v_site.id is null then raise exception 'Active property or tenant unavailable';end if;
  v_hash:=md5(to_jsonb(v_lease)::text||to_jsonb(v_tenant)::text||to_jsonb(v_unit)::text||to_jsonb(v_site)::text);
  if p_action='managed_maintenance' then
   if (p-array['tenancyId','title','priority'])<>'{}'::jsonb or jsonb_typeof(p->'title') is distinct from 'string' or p->>'priority' is null or p->>'priority' not in ('planned','urgent','emergency') then raise exception 'Invalid property action details';end if;
   v_name:=btrim(p->>'title');v_value:=p->>'priority';
   if length(v_name) not between 8 and 160 or exists(select 1 from public.business_requests where organisation_id=p_org and unit_id=v_unit.id and lower(btrim(title))=lower(v_name) and status not in ('completed','closed','cancelled')) then raise exception 'Repair details invalid or matching repair already open';end if;
   v_label:='Create internal maintenance request';v_summary:=jsonb_build_array('Tenant: '||v_tenant.name,'Property: '||v_site.name||' / '||v_unit.name,'Repair: '||v_name,'Priority: '||v_value,'Self-managed, General category; no contractor assigned or contacted.');
  elsif p_action='managed_move' then
   if (p-array['tenancyId','unitId','startsOn','leaseEndsOn','rentCents','dueDay'])<>'{}'::jsonb or jsonb_typeof(p->'unitId') is distinct from 'string' or jsonb_typeof(p->'startsOn') is distinct from 'string' or jsonb_typeof(p->'leaseEndsOn') is distinct from 'string' or (p->>'startsOn') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or (p->>'leaseEndsOn') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or jsonb_typeof(p->'rentCents') is distinct from 'number' or (p->>'rentCents') !~ '^[0-9]{1,8}$' or jsonb_typeof(p->'dueDay') is distinct from 'number' or (p->>'dueDay') !~ '^[0-9]{1,2}$' then raise exception 'Invalid property action details';end if;
   v_move:=(p->>'startsOn')::date;v_end:=(p->>'leaseEndsOn')::date;v_amount:=(p->>'rentCents')::bigint;v_due:=(p->>'dueDay')::int;
   if v_lease.ends_on is not null or v_move<p_date or v_move<=v_lease.starts_on or v_end<v_move or v_amount not between 0 and 10000000 or v_due not between 1 and 28 then raise exception 'Review agreed move dates and lease terms';end if;
   select * into v_dest from public.pm_units where organisation_id=p_org and id=(p->>'unitId')::uuid and archived_at is null and id<>v_unit.id and occupancy_status='vacant' for update;
   if not found then raise exception 'Vacant destination unit unavailable';end if;
   select * into v_destsite from public.business_sites where organisation_id=p_org and id=v_dest.site_id and archived_at is null for share;
   if not found then raise exception 'Active property unavailable';end if;
   if exists(select 1 from public.pm_tenancies where organisation_id=p_org and id<>v_lease.id and (unit_id=v_dest.id or tenant_id=v_tenant.id) and (ends_on is null or ends_on>=v_move)) then raise exception 'Destination or tenant has an overlapping tenancy';end if;
   v_hash:=md5(v_hash||to_jsonb(v_dest)::text||to_jsonb(v_destsite)::text);
   v_label:='Record agreed tenant move';
   v_summary:=jsonb_build_array('Tenant: '||v_tenant.name,'From: '||v_site.name||' / '||v_unit.name||' · End previous tenancy: '||(v_move-1),
    'To: '||v_destsite.name||' / '||v_dest.name||' · New tenancy start: '||v_move,'New lease end: '||v_end,
    'Monthly rent: R'||to_char(v_amount::numeric/100,'FM999999990.00')||' · Due day: '||v_due,
    'Existing ledger and deposit remain on previous tenancy; no charges, deposits or notices are transferred.');
  else
   if (p-array['tenancyId','months'])<>'{}'::jsonb or jsonb_typeof(p->'months') is distinct from 'number' or (p->>'months') !~ '^[0-9]{1,2}$' then raise exception 'Invalid property action details';end if;
   v_months:=(p->>'months')::int;
   if v_months not between 1 and 24 or v_lease.lease_ends_on is null or v_lease.lease_ends_on<p_date or v_lease.ends_on is not null then raise exception 'Review current lease dates before recording renewal';end if;
   v_end:=(v_lease.lease_ends_on+make_interval(months=>v_months))::date;
   v_label:='Record agreed lease renewal';v_summary:=jsonb_build_array('Tenant: '||v_tenant.name,'Property: '||v_site.name||' / '||v_unit.name,
    'Current lease end: '||v_lease.lease_ends_on,'New lease end: '||v_end,'Monthly rent unchanged: R'||to_char(v_lease.rent_cents::numeric/100,'FM999999990.00'),'Record agreed dates only; no lease document signed or notification sent.');
  end if;
 when 'managed_reading','managed_bill' then
  if p_action='managed_reading' then
   if (p-array['meterId','tenancyId','current'])<>'{}'::jsonb or jsonb_typeof(p->'meterId') is distinct from 'string' or jsonb_typeof(p->'tenancyId') is distinct from 'string' or jsonb_typeof(p->'current') is distinct from 'string' or (p->>'current') !~ '^(0|[1-9][0-9]{0,10})([.][0-9]{1,3})?$' then raise exception 'Invalid property action details';end if;
   v_current:=(p->>'current')::numeric;
   select * into v_meter from public.pm_meters where organisation_id=p_org and id=(p->>'meterId')::uuid for update;
   if not found then raise exception 'Registered meter unavailable';end if;
   select * into v_lease from public.pm_tenancies where organisation_id=p_org and id=(p->>'tenancyId')::uuid and unit_id=v_meter.unit_id and starts_on<=p_date and (ends_on is null or ends_on>=p_date) for share;
   if not found then raise exception 'Active tenancy unavailable';end if;
   select * into v_read from public.pm_readings where organisation_id=p_org and meter_id=v_meter.id order by reading_on desc limit 1;
   if p_date<=coalesce(v_read.reading_on,v_meter.installed_on) then raise exception 'Reading date must follow the previous reading';end if;
   if coalesce(v_read.reading_on,v_meter.installed_on)<v_lease.starts_on then raise exception 'Actual tenancy opening reading is required';end if;
   v_previous:=coalesce(v_read.current_value,v_meter.initial_reading);v_usage:=v_current-v_previous;
   if v_usage<0 then raise exception 'Closing reading is below the previous reading; review meter replacement';end if;
   v_expected:=round(v_usage*v_meter.tariff_cents)+v_meter.fixed_cents;
   if v_expected<0 or v_expected>99999999999 then raise exception 'Calculated utility charge outside allowed range';end if;
   v_label:='Record unbilled meter reading';
  else
   if (p-'readingId')<>'{}'::jsonb or jsonb_typeof(p->'readingId') is distinct from 'string' then raise exception 'Invalid property action details';end if;
   select * into v_read from public.pm_readings where organisation_id=p_org and id=(p->>'readingId')::uuid for update;
   if not found or v_read.ledger_id is not null or v_read.amount_cents<=0 or v_read.reading_on>p_date then raise exception 'Unbilled positive utility reading unavailable';end if;
   select * into v_meter from public.pm_meters where organisation_id=p_org and id=v_read.meter_id for share;
   if not found then raise exception 'Registered meter unavailable';end if;
   select * into v_lease from public.pm_tenancies where organisation_id=p_org and id=v_read.tenancy_id and unit_id=v_meter.unit_id for share;
   if not found then raise exception 'Reading tenancy unavailable';end if;
   v_previous:=v_read.previous;v_current:=v_read.current_value;v_usage:=v_read.consumption;v_expected:=v_read.amount_cents;
   v_label:='Post recorded utility bill';
  end if;
  select * into v_tenant from public.pm_tenants where organisation_id=p_org and id=v_lease.tenant_id for share;
  select * into v_unit from public.pm_units where organisation_id=p_org and id=v_meter.unit_id and archived_at is null for share;
  select * into v_site from public.business_sites where organisation_id=p_org and id=v_unit.site_id and archived_at is null for share;
  if v_tenant.id is null or v_unit.id is null or v_site.id is null then raise exception 'Active property or tenant unavailable';end if;
  v_hash:=md5(to_jsonb(v_meter)::text||coalesce(to_jsonb(v_read)::text,'')||to_jsonb(v_lease)::text||to_jsonb(v_tenant)::text||to_jsonb(v_unit)::text||to_jsonb(v_site)::text);
  v_summary:=jsonb_build_array('Tenant: '||v_tenant.name,'Property: '||v_site.name||' / '||v_unit.name,'Meter: '||v_meter.name||' ('||v_meter.kind||')',
   'Reading date: '||case when p_action='managed_reading' then p_date else v_read.reading_on end,
   'Previous: '||v_previous||' · Current: '||v_current||' · Consumption: '||v_usage||case when v_meter.kind='water' then ' kL' else ' kWh' end,
   'Charge: R'||to_char(v_expected::numeric/100,'FM999999990.00'),case when p_action='managed_reading' then 'Records reading only; no charge posted.' else 'Posts exact saved charge to rental ledger; no invoice sent or money moved.' end);
 when 'managed_quote' then
  if (p-array['quoteId','amountCents'])<>'{}'::jsonb or jsonb_typeof(p->'quoteId') is distinct from 'string' or jsonb_typeof(p->'amountCents') is distinct from 'number' or (p->>'amountCents') !~ '^[0-9]{1,8}$' then raise exception 'Invalid property action details';end if;
  select * into v_request from public.business_requests where organisation_id=p_org and id=(select request_id from public.business_quotes where organisation_id=p_org and id=(p->>'quoteId')::uuid) and status not in ('closed','cancelled','completed') for update;
  if not found then raise exception 'Open maintenance request unavailable';end if;
  select * into v_quote from public.business_quotes where organisation_id=p_org and id=(p->>'quoteId')::uuid and request_id=v_request.id and status='submitted' for update;
  v_amount:=(p->>'amountCents')::bigint;
  if not found or v_quote.currency<>'ZAR' or v_amount not between 1 and 10000000 or v_quote.amount*100<>v_amount or exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=v_request.id and status='approved') then raise exception 'Exact submitted quotation unavailable or already approved';end if;
  select * into v_site from public.business_sites where organisation_id=p_org and id=v_request.site_id and archived_at is null for share;
  if not found then raise exception 'Active property unavailable';end if;
  select md5(coalesce(jsonb_agg(to_jsonb(q) order by q.id)::text,'[]')),count(*) filter(where q.status='submitted' and q.id<>v_quote.id) into v_quote_hash,v_other
   from public.business_quotes q where q.organisation_id=p_org and q.request_id=v_request.id;
  v_hash:=md5(to_jsonb(v_request)::text||to_jsonb(v_site)::text||v_quote_hash);
  v_label:='Approve recorded quotation';v_summary:=jsonb_build_array('Property: '||v_site.name,'Request: '||v_request.title,'Contractor: '||v_quote.contractor_name,'Recorded amount: R'||to_char(v_quote.amount,'FM999999990.00'),'Approval also rejects '||v_other||' other submitted offers. No payment or message is sent.');
 when 'managed_status','managed_priority' then
  if jsonb_typeof(p->'requestId') is distinct from 'string' then raise exception 'Invalid property action details';end if;
  select * into v_request from public.business_requests where organisation_id=p_org and id=(p->>'requestId')::uuid for update;
  if not found or v_request.status in ('completed','closed','cancelled') then raise exception 'Open maintenance request unavailable';end if;
  select * into v_site from public.business_sites where organisation_id=p_org and id=v_request.site_id and archived_at is null for share;
  if not found then raise exception 'Active property unavailable';end if;
  v_hash:=md5(to_jsonb(v_request)::text||to_jsonb(v_site)::text);
  if p_action='managed_status' then
   if (p-array['requestId','status'])<>'{}'::jsonb or p->>'status' is distinct from 'completed' then raise exception 'Invalid property action details';end if;
   if v_request.status='awaiting_approval' or (exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=v_request.id) and not exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=v_request.id and status='approved')) then raise exception 'A quotation must be approved first';end if;
   v_label:='Mark maintenance completed';v_summary:=jsonb_build_array('Property: '||v_site.name,'Request: '||v_request.title,'Status: '||v_request.status||' → completed','No contractor payment or notice sent.');
  else
   if (p-array['requestId','priority'])<>'{}'::jsonb or p->>'priority' is null or p->>'priority' not in ('planned','urgent','emergency') then raise exception 'Invalid property action details';end if;
   if v_request.priority=p->>'priority' then raise exception 'Priority already matches';end if;
   v_label:='Change maintenance priority';v_summary:=jsonb_build_array('Property: '||v_site.name,'Request: '||v_request.title,'Priority: '||v_request.priority||' → '||(p->>'priority'),'No assigned contractor or status changes.');
  end if;
 else raise exception 'Unsupported property action';
 end case;
 return jsonb_build_object('action',p_action,'inputs',p,'label',v_label,'summary',v_summary,'date',p_date,'fingerprint',v_hash,'newLeaseEnd',v_end,'readingUsage',v_usage,'readingChargeCents',v_expected);
end $$;
revoke all on function public.pm_thabo_managed_scope(uuid,text),public.pm_thabo_managed_snapshot(uuid,text,jsonb,date) from public,anon,authenticated,service_role;

create function public.pm_thabo_prepare_managed(p_org uuid,p_action text,p_values jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.pm_thabo_managed_actions%rowtype;v_date date:=(now() at time zone 'Africa/Johannesburg')::date;v_snapshot jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 perform pg_advisory_xact_lock(hashtextextended('thabo-managed:'||p_org,0));
 v_snapshot:=public.pm_thabo_managed_snapshot(p_org,p_action,p_values,v_date);
 if (select count(*) from public.pm_thabo_managed_actions where organisation_id=p_org and actor_id=auth.uid() and created_at>now()-interval '1 hour')>=30 then raise exception 'Too many recent property previews';end if;
 insert into public.pm_thabo_managed_actions(organisation_id,actor_id,action,inputs,snapshot,action_date) values(p_org,auth.uid(),p_action,p_values,v_snapshot,v_date) returning * into v;
 return (v.snapshot-'fingerprint')||jsonb_build_object('id',v.id,'expiresAt',v.expires_at);
end $$;
create function public.pm_thabo_finish_managed(p_org uuid,p_id uuid,p_confirm boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.pm_thabo_managed_actions%rowtype;p jsonb;v_snapshot jsonb;v_id uuid;v_actual jsonb;v_result jsonb;v_unit uuid;v_person uuid;v_status text;
begin
 if auth.uid() is null or p_confirm is null then raise exception 'Explicit decision required';end if;
 perform pg_advisory_xact_lock(hashtextextended('thabo-managed:'||p_org,0));
 select * into v from public.pm_thabo_managed_actions where organisation_id=p_org and id=p_id and actor_id=auth.uid() for update;
 if not found then raise exception 'Property action unavailable';end if;
 perform public.pm_thabo_managed_scope(p_org,v.action);
 if v.completed_at is not null then
  if not p_confirm then raise exception 'Property action already recorded';end if;
  return v.result||jsonb_build_object('replayed',true);
 end if;
 if not p_confirm then update public.pm_thabo_managed_actions set cancelled_at=coalesce(cancelled_at,now()) where id=v.id;return jsonb_build_object('status','cancelled');end if;
 if v.cancelled_at is not null or v.expires_at<=now() then raise exception 'Property preview expired or cancelled';end if;
 -- Serialize names against the manual tenant create path during this short
 -- transaction; agent-to-agent duplicate protection also uses the org lock.
 if v.action='managed_tenant' then lock table public.pm_tenants in share row exclusive mode;end if;
 p:=v.inputs;
 v_snapshot:=public.pm_thabo_managed_snapshot(p_org,v.action,p,v.action_date);
 if v_snapshot is distinct from v.snapshot then raise exception 'Property records changed; prepare a fresh preview';end if;
 case v.action
 when 'managed_tenant' then
  v_actual:=public.pm_mutate(p_org,'tenant',jsonb_build_object('name',p->>'name','status','prospective'));
  v_id:=(v_actual->>'id')::uuid;
  if not exists(select 1 from public.pm_tenants where organisation_id=p_org and id=v_id and name=p->>'name' and status='prospective' and user_id is null) then raise exception 'Tenant record not verified';end if;
 when 'managed_phone' then
  update public.pm_tenants set phone=p->>'phone' where organisation_id=p_org and id=(p->>'tenantId')::uuid returning id into v_id;
  if not exists(select 1 from public.pm_tenants where organisation_id=p_org and id=v_id and phone=p->>'phone') then raise exception 'Contact record not verified';end if;
 when 'managed_unit' then
  v_actual:=public.pm_mutate(p_org,'unit',p||jsonb_build_object('type','Residential'));v_id:=(v_actual->>'id')::uuid;
  if not exists(select 1 from public.pm_units where organisation_id=p_org and id=v_id and site_id=(p->>'siteId')::uuid and name=p->>'name' and occupancy_status=p->>'occupancyStatus' and asking_rent_cents=(p->>'rentCents')::bigint) then raise exception 'Unit record not verified';end if;
 when 'managed_occupancy' then
  v_actual:=public.pm_mutate(p_org,'set_unit_occupancy',p);v_id:=(v_actual->>'id')::uuid;
  if not exists(select 1 from public.pm_units where organisation_id=p_org and id=v_id and occupancy_status=p->>'occupancyStatus') then raise exception 'Occupancy record not verified';end if;
 when 'managed_expense' then
  v_actual:=public.pm_mutate(p_org,'expense',p||jsonb_build_object('category','General','date',v.action_date,'key','thabo-managed:'||v.id,'confirm',true));v_id:=(v_actual->>'id')::uuid;
  if not exists(select 1 from public.pm_expenses where organisation_id=p_org and id=v_id and site_id=(p->>'siteId')::uuid and description=p->>'description' and amount_cents=(p->>'amountCents')::bigint and effective_on=v.action_date and voided_at is null) then raise exception 'Expense record not verified';end if;
 when 'managed_maintenance' then
  select unit_id into v_unit from public.pm_tenancies where organisation_id=p_org and id=(p->>'tenancyId')::uuid;
  v_actual:=public.pm_mutate(p_org,'maintenance',p||jsonb_build_object('unitId',v_unit,'description',p->>'title','category','General','coordination','self_managed'));v_id:=(v_actual->>'id')::uuid;
  if not exists(select 1 from public.business_requests where organisation_id=p_org and id=v_id and unit_id=v_unit and tenancy_id=(p->>'tenancyId')::uuid and title=p->>'title' and priority=p->>'priority' and coordination='self_managed' and assigned_contractor_id is null) then raise exception 'Maintenance record not verified';end if;
 when 'managed_reading' then
  v_actual:=public.pm_mutate(p_org,'reading',p||jsonb_build_object('date',v.action_date,'confirm',true));v_id:=(v_actual->>'id')::uuid;
  if not exists(select 1 from public.pm_readings where organisation_id=p_org and id=v_id and meter_id=(p->>'meterId')::uuid and tenancy_id=(p->>'tenancyId')::uuid and current_value=(p->>'current')::numeric and consumption=(v_snapshot->>'readingUsage')::numeric and amount_cents=(v_snapshot->>'readingChargeCents')::bigint and ledger_id is null) then raise exception 'Meter reading not verified';end if;
 when 'managed_bill' then
  v_actual:=public.pm_mutate(p_org,'post_reading',jsonb_build_object('id',p->>'readingId','confirm',true));v_id:=(v_actual->>'id')::uuid;
  if not exists(select 1 from public.pm_readings r join public.pm_ledger l on l.id=r.ledger_id and l.organisation_id=r.organisation_id and l.tenancy_id=r.tenancy_id where r.organisation_id=p_org and r.id=(p->>'readingId')::uuid and l.id=v_id and l.kind='utility' and l.amount_cents=(v_snapshot->>'readingChargeCents')::bigint) then raise exception 'Utility ledger charge not verified';end if;
 when 'managed_quote' then
  v_id:=(p->>'quoteId')::uuid;perform public.business_decide_quote(p_org,v_id,'approved',true);
  if not exists(select 1 from public.business_quotes q join public.business_requests r on r.id=q.request_id and r.organisation_id=q.organisation_id where q.organisation_id=p_org and q.id=v_id and q.status='approved' and q.amount*100=(p->>'amountCents')::bigint and r.status='approved' and r.approved_cost=q.amount) then raise exception 'Quotation approval not verified';end if;
 when 'managed_status' then
  v_id:=(p->>'requestId')::uuid;perform public.business_set_request_status(p_org,v_id,'completed');
  if not exists(select 1 from public.business_requests where organisation_id=p_org and id=v_id and status='completed') then raise exception 'Maintenance status not verified';end if;
 when 'managed_priority' then
  select priority into v_status from public.business_requests where organisation_id=p_org and id=(p->>'requestId')::uuid;
  update public.business_requests set priority=p->>'priority',updated_at=now() where organisation_id=p_org and id=(p->>'requestId')::uuid returning id into v_id;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail) values(p_org,v_id,auth.uid(),'priority_changed',v_status||' → '||(p->>'priority'));
  if not exists(select 1 from public.business_requests where organisation_id=p_org and id=v_id and priority=p->>'priority') then raise exception 'Maintenance priority not verified';end if;
 when 'managed_move' then
  select tenant_id into v_person from public.pm_tenancies where organisation_id=p_org and id=(p->>'tenancyId')::uuid;
  v_actual:=public.pm_mutate(p_org,'end_tenancy',jsonb_build_object('id',p->>'tenancyId','endsOn',(p->>'startsOn')::date-1));
  if (v_actual->>'id')::uuid is distinct from (p->>'tenancyId')::uuid then raise exception 'Previous tenancy end not verified';end if;
  v_actual:=public.pm_mutate(p_org,'tenancy',(p-'tenancyId')||jsonb_build_object('tenantId',v_person));v_id:=(v_actual->>'id')::uuid;
  if not exists(select 1 from public.pm_tenancies where organisation_id=p_org and id=(p->>'tenancyId')::uuid and tenant_id=v_person and ends_on=(p->>'startsOn')::date-1) or not exists(select 1 from public.pm_tenancies where organisation_id=p_org and id=v_id and tenant_id=v_person and unit_id=(p->>'unitId')::uuid and starts_on=(p->>'startsOn')::date and lease_ends_on=(p->>'leaseEndsOn')::date and rent_cents=(p->>'rentCents')::bigint and due_day=(p->>'dueDay')::int and ends_on is null) then raise exception 'Tenant move readback not verified';end if;
 when 'managed_renewal' then
  update public.pm_tenancies set lease_ends_on=(v_snapshot->>'newLeaseEnd')::date where organisation_id=p_org and id=(p->>'tenancyId')::uuid returning id into v_id;
  if not exists(select 1 from public.pm_tenancies where organisation_id=p_org and id=v_id and lease_ends_on=(v_snapshot->>'newLeaseEnd')::date) then raise exception 'Lease renewal not verified';end if;
 else raise exception 'Unsupported property action';
 end case;
 if v_id is null then raise exception 'Property record not verified';end if;
 insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail) values(p_org,auth.uid(),'thabo_'||v.action,v_id,'Confirmed property action '||v.id);
 v_result:=(v_snapshot-'fingerprint')||jsonb_build_object('status','recorded','id',v_id,'replayed',false);
 update public.pm_thabo_managed_actions set completed_at=now(),result=v_result where id=v.id;
 return v_result;
end $$;
revoke all on function public.pm_thabo_prepare_managed(uuid,text,jsonb),public.pm_thabo_finish_managed(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pm_thabo_prepare_managed(uuid,text,jsonb),public.pm_thabo_finish_managed(uuid,uuid,boolean) to authenticated;
commit;
