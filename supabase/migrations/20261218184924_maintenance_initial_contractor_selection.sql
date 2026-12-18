-- Save the optional contractor selection in the same transaction as the maintenance request.
alter table public.business_requests
 add column if not exists preferred_marketplace_provider_id integer,
 add column if not exists preferred_marketplace_provider_name text;
alter table public.business_requests add constraint business_requests_preferred_marketplace_provider_check
 check ((preferred_marketplace_provider_id is null and preferred_marketplace_provider_name is null)
 or (preferred_marketplace_provider_id > 0 and preferred_marketplace_provider_name is not null
 and length(trim(preferred_marketplace_provider_name)) between 1 and 140 and assigned_contractor_id is null));

-- Preserve the existing private assignment workflow; selecting a private contractor supersedes an earlier SCP preference.
create or replace function public.business_assign_contractor(p_org uuid,p_request uuid,p_contractor uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_name text;
begin
 if auth.uid() is null or coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
 select display_name into v_name from public.business_contractors where id=p_contractor and organisation_id=p_org;
 if v_name is null then raise exception 'Contractor unavailable'; end if;
 update public.business_requests set assigned_contractor_id=p_contractor,preferred_marketplace_provider_id=null,preferred_marketplace_provider_name=null,updated_at=now()
 where id=p_request and organisation_id=p_org and status not in ('closed','cancelled');
 if not found then raise exception 'Request unavailable'; end if;
 insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
 values(p_org,p_request,auth.uid(),'contractor_assigned','Assigned contractor: ' || v_name);
end $$;

-- Internal helper; no unauthorised callers can use it directly.
create or replace function public.business_apply_initial_contractor(p_org uuid,p_request uuid,p_contractor uuid,p_provider integer)
returns void language plpgsql security invoker set search_path='' as $$
declare v_name text;
begin
 if auth.uid() is null or coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
 if p_contractor is not null and p_provider is not null then raise exception 'Choose one contractor'; end if;
 if p_contractor is not null then
  perform public.business_assign_contractor(p_org,p_request,p_contractor);
 elsif p_provider is not null then
  select left(coalesce(nullif(trim(a.name),''),nullif(trim(concat_ws(' ',a.first_name,a.last_name)),''),'SCP provider'),140)
    into v_name from public.artisans a where a.id=p_provider and a.status='active' and a.approval_status='approved';
  if v_name is null then raise exception 'SCP provider unavailable'; end if;
  update public.business_requests set assigned_contractor_id=null,preferred_marketplace_provider_id=p_provider,preferred_marketplace_provider_name=v_name,updated_at=now()
  where id=p_request and organisation_id=p_org and status not in ('closed','cancelled','completed');
  if not found then raise exception 'Request unavailable'; end if;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
   values(p_org,p_request,auth.uid(),'contractor_assigned','Preferred SCP provider: '||v_name||' (not contacted)');
 end if;
end $$;
revoke all on function public.business_apply_initial_contractor(uuid,uuid,uuid,integer) from public,anon,authenticated;

create or replace function public.business_create_request_with_contractor(
 p_org uuid,p_site uuid,p_title text,p_description text,p_category text,p_priority text,p_coordination text,p_due_at timestamptz,p_estimated_cost numeric,p_contractor uuid,p_provider integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if auth.uid() is null or coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
 v_id:=public.business_create_request(p_org,p_site,p_title,p_description,p_category,p_priority,p_coordination,p_due_at,p_estimated_cost);
 perform public.business_apply_initial_contractor(p_org,v_id,p_contractor,p_provider);
 return v_id;
end $$;
revoke all on function public.business_create_request_with_contractor(uuid,uuid,text,text,text,text,text,timestamptz,numeric,uuid,integer) from public,anon,authenticated;
grant execute on function public.business_create_request_with_contractor(uuid,uuid,text,text,text,text,text,timestamptz,numeric,uuid,integer) to authenticated;

create or replace function public.pm_create_maintenance_with_contractor(p_org uuid,p jsonb,p_contractor uuid,p_provider integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb; v_id uuid;
begin
 if auth.uid() is null or coalesce(public.business_role(p_org),'') not in ('owner','manager') then raise exception 'Property manager permission required'; end if;
 v_result:=public.pm_mutate(p_org,'maintenance',p);
 v_id:=(v_result->>'id')::uuid;
 if v_id is null then raise exception 'Maintenance request unavailable'; end if;
 perform public.business_apply_initial_contractor(p_org,v_id,p_contractor,p_provider);
 return v_result;
end $$;
revoke all on function public.pm_create_maintenance_with_contractor(uuid,jsonb,uuid,integer) from public,anon,authenticated;
grant execute on function public.pm_create_maintenance_with_contractor(uuid,jsonb,uuid,integer) to authenticated;
