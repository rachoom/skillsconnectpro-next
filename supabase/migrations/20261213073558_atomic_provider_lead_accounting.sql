create table public.provider_lead_allocations (
 invitation_id uuid primary key references public.lead_invitations(id) on delete restrict,
 provider_id integer not null references public.artisans(id),
 allocation_kind text not null check(allocation_kind in ('free','subscription','lead_pack','legacy')),
 entitlement_id uuid references public.subscription_entitlements(id),
 allocated_at timestamptz not null default now(),
 check ((allocation_kind in ('subscription','lead_pack'))=(entitlement_id is not null))
);
alter table public.provider_lead_allocations enable row level security;
revoke all on public.provider_lead_allocations from public,anon,authenticated;
grant select,insert on public.provider_lead_allocations to service_role;
create index provider_lead_allocations_provider_idx on public.provider_lead_allocations(provider_id,allocation_kind);
insert into public.provider_lead_allocations(invitation_id,provider_id,allocation_kind,allocated_at)
select lead_invitation_id,provider_id,'legacy',created_at from public.provider_responses where response_type<>'declined' on conflict do nothing;
CREATE OR REPLACE FUNCTION public.scp_submit_provider_response(p_invitation_id uuid, p_provider_id integer, p_free_limit integer, p_response jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_inv public.lead_invitations%rowtype; v_ent public.subscription_entitlements%rowtype; v_project public.projects%rowtype; v_type text:=p_response->>'response_type'; v_status text; v_kind text; v_response_id uuid; v_used integer;
begin
 if p_free_limit is null or p_free_limit<0 or p_free_limit>10000 or v_type is null or v_type not in ('available_now','available_today','available_tomorrow','available_this_week','available_next_week','site_visit','estimate','need_information','declined') then raise exception 'Invalid response' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('scp-provider-leads:'||p_provider_id::text,0));
 select * into v_inv from public.lead_invitations where id=p_invitation_id and provider_id=p_provider_id;
 if not found then raise exception 'Opportunity not found' using errcode='P0002'; end if;
 select * into v_project from public.projects where id=v_inv.project_id for update;
 select * into v_inv from public.lead_invitations where id=p_invitation_id and provider_id=p_provider_id for update;
 if v_inv.status in ('cancelled','expired','failed') or v_inv.response_token_expires_at<=now() or v_project.status not in ('assessment_complete','matching','responses_received') then raise exception 'This opportunity is closed or expired. No lead credit was used.' using errcode='22023'; end if;
 if v_type<>'declined' and not exists(select 1 from public.provider_lead_allocations where invitation_id=p_invitation_id) then
  if exists(select 1 from public.provider_responses where lead_invitation_id=p_invitation_id and response_type<>'declined') then
   v_kind:='legacy';
  else
   select count(*) into v_used from public.provider_lead_allocations where provider_id=p_provider_id and allocation_kind in ('free','legacy');
   if v_used<p_free_limit then v_kind:='free';
   else
    select * into v_ent from public.subscription_entitlements where subject_type='provider' and subject_id=p_provider_id::text and status in ('active','trial') and starts_at<=now() and (ends_at is null or ends_at>now()) and plan_code in ('starter_monthly','growth_monthly','pro_monthly','lead_pack_4','lead_pack_10','lead_pack_25') and qualified_leads_used<coalesce(qualified_leads_limit,case plan_code when 'starter_monthly' then 15 when 'growth_monthly' then 40 when 'pro_monthly' then 100 else 0 end)
    order by case when plan_code like 'lead_pack_%' then 1 else 0 end,created_at desc,id limit 1 for update;
    if not found then raise exception 'LEAD_ALLOWANCE_EXHAUSTED' using errcode='P0001'; end if;
    v_kind:=case when v_ent.plan_code like 'lead_pack_%' then 'lead_pack' else 'subscription' end;
    update public.subscription_entitlements set qualified_leads_used=qualified_leads_used+1,updated_at=now() where id=v_ent.id;
   end if;
  end if;
  insert into public.provider_lead_allocations(invitation_id,provider_id,allocation_kind,entitlement_id) values(p_invitation_id,p_provider_id,v_kind,v_ent.id);
 end if;
 insert into public.provider_responses(lead_invitation_id,project_id,provider_id,response_type,arrival_window_start,arrival_window_end,site_visit_fee,estimate_min,estimate_max,estimate_currency,provider_message,valid_until)
 values(p_invitation_id,v_inv.project_id,p_provider_id,v_type,(p_response->>'arrival_window_start')::timestamptz,(p_response->>'arrival_window_end')::timestamptz,(p_response->>'site_visit_fee')::numeric,(p_response->>'estimate_min')::numeric,(p_response->>'estimate_max')::numeric,coalesce(p_response->>'estimate_currency','ZAR'),p_response->>'provider_message',(p_response->>'valid_until')::timestamptz)
 on conflict(lead_invitation_id) do update set response_type=excluded.response_type,arrival_window_start=excluded.arrival_window_start,arrival_window_end=excluded.arrival_window_end,site_visit_fee=excluded.site_visit_fee,estimate_min=excluded.estimate_min,estimate_max=excluded.estimate_max,estimate_currency=excluded.estimate_currency,provider_message=excluded.provider_message,valid_until=excluded.valid_until,updated_at=now()
 returning id into v_response_id;
 v_status:=case when v_type='declined' then 'declined' else 'accepted' end;
 update public.lead_invitations set status=v_status where id=p_invitation_id;
 if v_type<>'declined' then update public.projects set status='responses_received' where id=v_inv.project_id; end if;
 insert into public.project_status_events(project_id,event_type,actor_type,actor_id,message,event_data) values(v_inv.project_id,case when v_type='declined' then 'provider_declined' else 'provider_response_received' end,'provider',p_provider_id::text,case when v_type='declined' then 'A provider declined the opportunity.' else 'A provider submitted an availability or estimate response.' end,jsonb_build_object('invitationId',p_invitation_id,'responseId',v_response_id,'responseType',v_type));
 return jsonb_build_object('responseId',v_response_id,'projectId',v_inv.project_id,'invitationStatus',v_status);
end; $function$
;
revoke all on function public.scp_submit_provider_response(uuid,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.scp_submit_provider_response(uuid,integer,integer,jsonb) to service_role;
