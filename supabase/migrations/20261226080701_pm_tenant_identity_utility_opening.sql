-- Protect the new tenant from pre-tenancy utility consumption and avoid implicit same-name tenant merges.
CREATE OR REPLACE FUNCTION public.pm_mutate(p_org uuid, p_action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r text; v_id uuid; v_unit public.pm_units%rowtype; v_t public.pm_tenancies%rowtype;
 v_l public.pm_ledger%rowtype; v_meter public.pm_meters%rowtype; v_read public.pm_readings%rowtype;
 v_date date; v_end date; v_amount bigint; v_previous numeric; v_consumption numeric; v_source text; v_count int:=0;
 v_uid uuid; v_name text; v_status text; v_site uuid; v_tenant uuid; v_old public.pm_expenses%rowtype;
 v_current numeric; v_opening numeric; v_read_note text:='';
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
 elsif p_action in ('site','archive_site','unit','set_unit_occupancy','archive_unit','tenant','tenancy','end_tenancy','portal_link','maintenance') then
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
   v_status:=nullif(p->>'occupancyStatus','');
   if v_status is not null and v_status not in ('vacant','occupied') then raise exception 'Select Vacant or Occupied'; end if;
   if nullif(p->>'id','') is null then
    insert into public.pm_units(organisation_id,site_id,name,unit_type,asking_rent_cents,occupancy_status)
     values(p_org,(p->>'siteId')::uuid,p->>'name',coalesce(p->>'type','Residential'),coalesce((p->>'rentCents')::bigint,0),coalesce(v_status,'vacant')) returning id into v_id;
   else
    select * into v_unit from public.pm_units where id=(p->>'id')::uuid and organisation_id=p_org and archived_at is null for update;
    if v_unit.id is null then raise exception 'Rental unit unavailable'; end if;
    if exists(select 1 from public.pm_tenancies t where t.unit_id=v_unit.id and t.organisation_id=p_org and t.starts_on<=current_date and (t.ends_on is null or t.ends_on>=current_date)) then
     if v_status='vacant' then raise exception 'End the active tenancy before marking this unit vacant'; end if;
     v_status:='vacant'; -- Active tenancy determines occupancy, not a persistent manual flag.
    end if;
    update public.pm_units set name=p->>'name',unit_type=coalesce(p->>'type','Residential'),
     asking_rent_cents=coalesce((p->>'rentCents')::bigint,0),occupancy_status=coalesce(v_status,v_unit.occupancy_status)
     where organisation_id=p_org and id=v_unit.id returning id into v_id;
   end if;
  elsif p_action='set_unit_occupancy' then
   v_status:=p->>'occupancyStatus';
   if coalesce(v_status,'') not in ('vacant','occupied') then raise exception 'Select Vacant or Occupied'; end if;
   select * into v_unit from public.pm_units where id=(p->>'unitId')::uuid and organisation_id=p_org and archived_at is null for update;
   if v_unit.id is null then raise exception 'Rental unit unavailable'; end if;
   if exists(select 1 from public.pm_tenancies t where t.unit_id=v_unit.id and t.organisation_id=p_org and t.starts_on<=current_date and (t.ends_on is null or t.ends_on>=current_date)) then
    if v_status='vacant' then raise exception 'End the active tenancy before marking this unit vacant'; end if;
    v_status:='vacant';
   end if;
   update public.pm_units set occupancy_status=v_status where id=v_unit.id and organisation_id=p_org returning id into v_id;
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
   if v_date<=current_date and (v_end is null or v_end>=current_date) then
    update public.pm_units set occupancy_status='vacant' where id=v_unit.id and organisation_id=p_org;
   end if;
   update public.pm_tenants set status='active' where id=(p->>'tenantId')::uuid and organisation_id=p_org;
  elsif p_action='end_tenancy' then
   select * into v_t from public.pm_tenancies where id=(p->>'id')::uuid and organisation_id=p_org for update;
   if v_t.id is null or v_t.ends_on is not null then raise exception 'End date already recorded or tenancy unavailable'; end if;
   update public.pm_tenancies set ends_on=(p->>'endsOn')::date where id=v_t.id returning id into v_id;
   if (p->>'endsOn')::date<current_date
      and not exists(select 1 from public.pm_tenancies t where t.organisation_id=p_org and t.unit_id=v_t.unit_id and t.starts_on<=current_date and (t.ends_on is null or t.ends_on>=current_date)) then
    update public.pm_units set occupancy_status='vacant' where id=v_t.unit_id and organisation_id=p_org;
   end if;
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
   v_current:=(p->>'initial')::numeric;
   if v_current is null or not (v_current between 0 and 99999999999.999) or v_current<>round(v_current,3) then raise exception 'Opening reading must be a non-negative number with at most three decimal places';end if;
   if not exists(select 1 from public.pm_units u join public.business_sites s on s.id=u.site_id and s.organisation_id=u.organisation_id where u.id=(p->>'unitId')::uuid and u.organisation_id=p_org and u.archived_at is null and s.archived_at is null) then raise exception 'Register meters only for active rental units';end if;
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
   v_current:=(p->>'current')::numeric;
   if v_current is null or not (v_current between 0 and 99999999999.999) or v_current<>round(v_current,3) then raise exception 'Current reading must be a non-negative number with at most three decimal places';end if;
   v_opening:=nullif(p->>'tenancyOpening','')::numeric;
   -- A reading taken before the selected tenancy cannot establish that tenant's consumption.
   if coalesce(v_read.reading_on,v_meter.installed_on)<v_t.starts_on then
    if v_opening is null then raise exception 'Enter the actual meter reading at the start of this tenancy before calculating a charge';end if;
    if not (v_opening between v_previous and v_current) or v_opening<>round(v_opening,3) then raise exception 'Tenancy opening reading must be between the previous and current readings, with at most three decimal places';end if;
    v_read_note:='Confirmed tenancy opening reading '||v_opening||' on '||v_t.starts_on||'; prior recorded reading '||v_previous;
    v_previous:=v_opening;
   elsif v_opening is not null then
    raise exception 'A tenancy opening reading is only needed when the previous reading predates this tenancy';
   end if;
   v_consumption:=v_current-v_previous;
   if v_consumption<0 then raise exception 'Negative consumption. Register a replacement meter with its opening reading instead'; end if;
   insert into public.pm_readings(organisation_id,meter_id,tenancy_id,reading_on,previous,current_value,consumption,tariff_cents,fixed_cents,amount_cents,actor_id,reset_note)
    values(p_org,v_meter.id,v_t.id,v_date,v_previous,v_current,v_consumption,v_meter.tariff_cents,v_meter.fixed_cents,round(v_consumption*v_meter.tariff_cents)+v_meter.fixed_cents,auth.uid(),v_read_note) returning id into v_id;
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
 if p_action in ('site','unit','set_unit_occupancy','tenant','archive_site','archive_unit','end_tenancy','portal_link') and v_id is null then raise exception 'Record unavailable'; end if;
 insert into public.pm_audit(organisation_id,actor_id,action,record_id,detail) values(p_org,auth.uid(),p_action,v_id,left(coalesce(p->>'reason',p->>'description',p->>'name','Property workspace updated'),500));
 return jsonb_build_object('ok',true,'id',v_id,'count',v_count);
end $function$
;

CREATE OR REPLACE FUNCTION public.pm_import(p_org uuid, p_key text, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
   -- First recognise the same tenancy in a re-import. A name alone never establishes identity across rental units.
   v_tenant:=null;
   select n.id into v_tenant from public.pm_tenancies t
    join public.pm_tenants n on n.id=t.tenant_id and n.organisation_id=t.organisation_id
    where t.organisation_id=p_org and t.unit_id=v_unit and t.starts_on=(item->>'start')::date
     and n.name=item->>'tenant' and lower(trim(n.email))=lower(trim(coalesce(item->>'email','')))
     and trim(n.phone)=trim(coalesce(item->>'phone',''));
   if v_tenant is null and length(trim(coalesce(item->>'email','')))>0 then
    select count(*) into v_existing from public.pm_tenants where organisation_id=p_org and name=item->>'tenant' and lower(trim(email))=lower(trim(item->>'email'));
    if v_existing>1 then raise exception 'Ambiguous tenant identity; resolve the duplicate records before importing';end if;
    select id into v_tenant from public.pm_tenants where organisation_id=p_org and name=item->>'tenant' and lower(trim(email))=lower(trim(item->>'email'));
   end if;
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
end $function$
;
