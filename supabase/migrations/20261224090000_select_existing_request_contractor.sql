-- Tenant-created and previously unassigned repairs must support the same
-- contractor selection as new maintenance requests. No dispatch is implied.
create function public.business_select_request_contractor(
 p_org uuid,p_request uuid,p_contractor uuid,p_provider integer
) returns void language plpgsql security definer set search_path='' as $$
declare v_request public.business_requests%rowtype;
begin
 if auth.uid() is null or coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator')
   then raise exception 'Permission denied';end if;
 if (p_contractor is null)=(p_provider is null) then raise exception 'Choose one contractor';end if;
 select * into v_request from public.business_requests where id=p_request and organisation_id=p_org for update;
 if not found or v_request.approved_cost is not null
    or v_request.status not in ('request_received','assessment_required','contractor_sourcing','awaiting_quotations','awaiting_approval','on_hold')
    then raise exception 'This request is no longer open for contractor selection';end if;
 if exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=p_request and status in ('submitted','approved'))
    then raise exception 'Resolve the existing quotation before changing contractor';end if;
 perform public.business_apply_initial_contractor(p_org,p_request,p_contractor,p_provider);
end $$;
revoke all on function public.business_select_request_contractor(uuid,uuid,uuid,integer) from public,anon;
grant execute on function public.business_select_request_contractor(uuid,uuid,uuid,integer) to authenticated;
