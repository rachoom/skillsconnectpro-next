-- Additive, test-only operation pilot. Existing manual routines remain the write authority.
create table if not exists public.pm_thabo_operations (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null references public.business_organisations(id),
 actor_id uuid not null references auth.users(id),
 tenancy_id uuid not null,
 action text not null check (action in ('maintenance','tenant','unit','expense')),
 payload jsonb not null,
 preview jsonb not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '10 minutes'),
 cancelled_at timestamptz,
 completed_at timestamptz,
 result_id uuid,
 check ((completed_at is null)=(result_id is null)),
 check (cancelled_at is null or completed_at is null)
);
alter table public.pm_thabo_operations enable row level security;
revoke all on public.pm_thabo_operations from public, anon, authenticated;
create index if not exists pm_thabo_operations_actor_recent on public.pm_thabo_operations(organisation_id,actor_id,created_at desc);

-- Exact scoped account, unique designated test tenancy, and an enabled module.
create or replace function public.pm_thabo_operation_context(p_org uuid,p_tenancy uuid,p_action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_name text; v_role text; v_unit uuid; v_site uuid; v_unit_name text; v_site_name text; v_count int;
begin
 v_name:=public.pm_thabo_require_rent_pilot(p_org);
 if not public.pm_thabo_rent_pilot_enabled(p_org) then raise exception 'Test operation access is unavailable'; end if;
 if p_action not in ('statement','maintenance','tenant','unit','expense') or p_action is null then raise exception 'Unsupported test operation'; end if;
 v_role:=public.business_role(p_org);
 if p_action in ('maintenance','tenant','unit') and coalesce(v_role,'') not in ('owner','manager') then raise exception 'Property manager permission required'; end if;
 if p_action='expense' and not public.pm_enabled(p_org,'expenses') then raise exception 'Expense module inactive'; end if;
 select count(*) into v_count from public.pm_tenancies t join public.pm_tenants n on n.id=t.tenant_id and n.organisation_id=t.organisation_id
 where t.organisation_id=p_org and lower(btrim(n.name))=lower(btrim(v_name));
 if v_count<>1 then raise exception 'Designated test tenancy is ambiguous or unavailable'; end if;
 perform public.pm_thabo_check_test_tenant(p_org,p_tenancy,v_name);
 select u.id,s.id,u.name,s.name into v_unit,v_site,v_unit_name,v_site_name
 from public.pm_tenancies t join public.pm_units u on u.id=t.unit_id and u.organisation_id=t.organisation_id
 join public.business_sites s on s.id=u.site_id and s.organisation_id=u.organisation_id
 where t.id=p_tenancy and t.organisation_id=p_org
 and (p_action='statement' or (u.archived_at is null and s.archived_at is null))
 for share of t,u,s;
 if not found then raise exception 'Designated test property or unit unavailable'; end if;
 return jsonb_build_object('tenancyId',p_tenancy,'tenant',v_name,'unitId',v_unit,'unit',v_unit_name,'siteId',v_site,'property',v_site_name);
end $$;
revoke all on function public.pm_thabo_operation_context(uuid,uuid,text) from public,anon,authenticated;
-- This read-only helper returns only the authorized test statement target.
create or replace function public.pm_thabo_statement_target(p_org uuid,p_tenancy uuid) returns jsonb
language sql security definer set search_path='' as $$
 select public.pm_thabo_operation_context(p_org,p_tenancy,'statement')
$$;
revoke all on function public.pm_thabo_statement_target(uuid,uuid) from public,anon;
grant execute on function public.pm_thabo_statement_target(uuid,uuid) to authenticated;

create or replace function public.pm_thabo_prepare_operation(p_org uuid,p_tenancy uuid,p_action text,p_values jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_context jsonb; v_label text; v_amount bigint; v_date date:=(now() at time zone 'Africa/Johannesburg')::date;
 v_id uuid:=gen_random_uuid(); v_expiry timestamptz:=now()+interval '10 minutes'; v_payload jsonb; v_preview jsonb;
begin
 v_context:=public.pm_thabo_operation_context(p_org,p_tenancy,p_action);
 if p_action='statement' then raise exception 'Unsupported test operation'; end if;
 if jsonb_typeof(p_values) is distinct from 'object' or (p_values-'label'-'amountCents') <> '{}'::jsonb or jsonb_typeof(p_values->'label') is distinct from 'string' then raise exception 'Invalid test operation details'; end if;
 v_label:=btrim(p_values->>'label');
 if v_label !~ '^Thabo Test [[:alnum:]][[:alnum:] ._-]{2,99}$' then raise exception 'Use a clearly labelled Thabo Test record'; end if;
 if p_action in ('expense','unit') then
  if jsonb_typeof(p_values->'amountCents') is distinct from 'number' or (p_values->>'amountCents') !~ '^[0-9]{1,9}$' then raise exception 'Enter an exact rand amount'; end if;
  v_amount:=(p_values->>'amountCents')::bigint;
  if v_amount>10000000 or (p_action='expense' and v_amount<=0) then raise exception 'Test amount outside allowed range'; end if;
 elsif p_values ? 'amountCents' then raise exception 'Unexpected amount'; end if;
 -- Narrow canonical payload (never pass arbitrary user JSON to pm_mutate).
 case p_action
 when 'maintenance' then v_payload:=jsonb_build_object('title',v_label,'description',v_label,'unitId',v_context->>'unitId','category','General','priority','planned','coordination','self_managed');
 when 'tenant' then v_payload:=jsonb_build_object('name',v_label,'status','prospective','notes','Synthetic Thabo pilot record');
 when 'unit' then v_payload:=jsonb_build_object('name',v_label,'siteId',v_context->>'siteId','type','Residential','occupancyStatus','vacant','rentCents',v_amount);
 when 'expense' then v_payload:=jsonb_build_object('description',v_label,'siteId',v_context->>'siteId','unitId',v_context->>'unitId','category','General','date',v_date,'amountCents',v_amount,'key','thabo-operation:'||v_id,'confirm',true);
 else raise exception 'Unsupported test operation';
 end case;
 perform pg_advisory_xact_lock(hashtextextended('pm-thabo-operations:'||p_org::text,0));
 if (select count(*) from public.pm_thabo_operations where organisation_id=p_org and actor_id=auth.uid() and created_at>now()-interval '10 minutes')>=20 then raise exception 'Too many recent test previews'; end if;
 v_preview:=v_context||jsonb_build_object('id',v_id,'action',p_action,'label',v_label,'amountCents',v_amount,'date',v_date,'expiresAt',v_expiry);
 insert into public.pm_thabo_operations(id,organisation_id,actor_id,tenancy_id,action,payload,preview,expires_at)
 values(v_id,p_org,auth.uid(),p_tenancy,p_action,v_payload,v_preview,v_expiry);
 return v_preview;
end $$;
revoke all on function public.pm_thabo_prepare_operation(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.pm_thabo_prepare_operation(uuid,uuid,text,jsonb) to authenticated;

create or replace function public.pm_thabo_finish_operation(p_org uuid,p_id uuid,p_confirm boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.pm_thabo_operations%rowtype; v_context jsonb; v_actual jsonb; v_id uuid; v_label text;
begin
 if auth.uid() is null or not public.pm_thabo_rent_pilot_enabled(p_org) then raise exception 'Test operation access is unavailable'; end if;
 if p_confirm is null then raise exception 'Explicit action decision required'; end if;
 perform pg_advisory_xact_lock(hashtextextended('pm-thabo-operations:'||p_org::text,0));
 select * into v from public.pm_thabo_operations where id=p_id and organisation_id=p_org and actor_id=auth.uid() for update;
 if not found then raise exception 'Test operation unavailable'; end if;
 v_context:=public.pm_thabo_operation_context(p_org,v.tenancy_id,v.action);
 if v.completed_at is not null then
  return jsonb_build_object('status','recorded','id',v.result_id,'action',v.action,'replayed',true,'label',v.preview->>'label');
 end if;
 if v.cancelled_at is not null then return jsonb_build_object('status','cancelled'); end if;
 if not p_confirm then
  update public.pm_thabo_operations set cancelled_at=now() where id=v.id;
  return jsonb_build_object('status','cancelled');
 end if;
 if v.expires_at<=now() then raise exception 'Test preview expired'; end if;
 if not (v.preview @> v_context) or (v.action='expense' and (v.preview->>'date')::date<>(now() at time zone 'Africa/Johannesburg')::date) then raise exception 'Test scope or date changed; prepare a fresh preview'; end if;
 v_label:=v.preview->>'label';
 -- Separate confirmations of the same synthetic record cannot silently duplicate it.
 if v.action='tenant' and exists(select 1 from public.pm_tenants where organisation_id=p_org and lower(btrim(name))=lower(v_label))
 or v.action='unit' and exists(select 1 from public.pm_units where organisation_id=p_org and site_id=(v.payload->>'siteId')::uuid and lower(btrim(name))=lower(v_label))
 or v.action='maintenance' and exists(select 1 from public.business_requests where organisation_id=p_org and unit_id=(v.payload->>'unitId')::uuid and lower(btrim(title))=lower(v_label))
 or v.action='expense' and exists(select 1 from public.pm_expenses where organisation_id=p_org and site_id=(v.payload->>'siteId')::uuid and unit_id=(v.payload->>'unitId')::uuid and effective_on=(v.payload->>'date')::date and amount_cents=(v.payload->>'amountCents')::bigint and lower(btrim(description))=lower(v_label) and voided_at is null)
 then raise exception 'Matching test record already exists; review the workspace'; end if;
 v_actual:=public.pm_mutate(p_org,v.action,v.payload);
 v_id:=(v_actual->>'id')::uuid;
 if v_id is null or v_actual->>'ok' is distinct from 'true' then raise exception 'Test record not verified'; end if;
 -- Check actual persisted state inside the same transaction before acknowledging.
 if v.action='tenant' and not exists(select 1 from public.pm_tenants where id=v_id and organisation_id=p_org and name=v_label and status='prospective' and user_id is null)
 or v.action='unit' and not exists(select 1 from public.pm_units where id=v_id and organisation_id=p_org and name=v_label and site_id=(v.payload->>'siteId')::uuid and occupancy_status='vacant' and asking_rent_cents=(v.payload->>'rentCents')::bigint)
 or v.action='maintenance' and not exists(select 1 from public.business_requests where id=v_id and organisation_id=p_org and title=v_label and description=v_label and unit_id=(v.payload->>'unitId')::uuid and coordination='self_managed' and assigned_contractor_id is null)
 or v.action='expense' and not exists(select 1 from public.pm_expenses where id=v_id and organisation_id=p_org and description=v_label and amount_cents=(v.payload->>'amountCents')::bigint and effective_on=(v.payload->>'date')::date and voided_at is null)
 then raise exception 'Test record not verified'; end if;
 update public.pm_thabo_operations set completed_at=now(),result_id=v_id where id=v.id;
 return jsonb_build_object('status','recorded','id',v_id,'action',v.action,'replayed',false,'label',v_label);
end $$;
revoke all on function public.pm_thabo_finish_operation(uuid,uuid,boolean) from public,anon;
grant execute on function public.pm_thabo_finish_operation(uuid,uuid,boolean) to authenticated;
