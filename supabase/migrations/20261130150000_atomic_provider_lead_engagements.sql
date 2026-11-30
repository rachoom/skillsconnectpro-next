begin;
create table if not exists public.provider_lead_engagements (
 provider_id text not null,
 project_id uuid not null,
 invitation_id uuid not null,
 credit_source text not null check (credit_source in ('free','subscription','lead_pack','legacy')),
 entitlement_id uuid,
 created_at timestamptz not null default now(),
 primary key(provider_id,project_id)
);
alter table public.provider_lead_engagements enable row level security;
revoke all on public.provider_lead_engagements from public,anon,authenticated;
grant select,insert on public.provider_lead_engagements to service_role;
-- Preserve previously engaged opportunities without charging again. Historical
-- engagements count toward the introductory allowance; never debit paid balances retroactively.
insert into public.provider_lead_engagements(provider_id,project_id,invitation_id,credit_source,created_at)
select distinct on (i.provider_id::text,i.project_id) i.provider_id::text,i.project_id,i.id,'legacy',coalesce(r.created_at,i.created_at)
from public.lead_invitations i left join public.provider_responses r on r.lead_invitation_id=i.id
where i.status='accepted' or r.response_type<>'declined'
order by i.provider_id::text,i.project_id,coalesce(r.created_at,i.created_at)
on conflict(provider_id,project_id) do nothing;

create or replace function public.save_qualified_provider_response(p_invitation_id uuid,p_provider_id text,p_response jsonb,p_free_limit integer)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare
 inv public.lead_invitations%rowtype;
 ent public.subscription_entitlements%rowtype;
 kind text;
 source text;
 rid uuid;
 target_status text;
 free_used integer;
 existing_engagement boolean;
 response_kind text := p_response->>'response_type';
 project_status text;
begin
 if p_provider_id is null or p_free_limit is null or p_free_limit<0 then raise exception 'Invalid provider allowance'; end if;
 -- All responses for a single provider serialize across different projects.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('scp-lead:'||p_provider_id,0));
 select * into inv from public.lead_invitations where id=p_invitation_id and provider_id::text=p_provider_id for update;
 if not found then raise exception 'Provider opportunity not found.'; end if;
 if inv.status in ('cancelled','expired','failed') or (inv.response_token_expires_at is not null and inv.response_token_expires_at<=now()) then raise exception 'This opportunity has expired or is unavailable.'; end if;
 select status into project_status from public.projects where id=inv.project_id for update;
 if not found or project_status in ('completed','cancelled','unfulfilled') then raise exception 'This project is closed.'; end if;
 if response_kind is null or response_kind not in ('available_now','available_today','available_tomorrow','available_this_week','available_next_week','site_visit','estimate','need_information','declined') then raise exception 'Invalid response type.'; end if;
 select exists(select 1 from public.provider_lead_engagements where provider_id=p_provider_id and project_id=inv.project_id) into existing_engagement;
 if response_kind<>'declined' and not existing_engagement then
  select count(*) into free_used from public.provider_lead_engagements where provider_id=p_provider_id and credit_source in ('free','legacy');
  if free_used<p_free_limit then source:='free';
  else
   select * into ent from public.subscription_entitlements
   where subject_type='provider' and subject_id=p_provider_id and status in ('active','trial')
     and starts_at<=now() and (ends_at is null or ends_at>now())
     and plan_code in ('starter_monthly','growth_monthly','pro_monthly','lead_pack_4','lead_pack_10','lead_pack_25')
     and qualified_leads_used<coalesce(qualified_leads_limit,case plan_code when 'starter_monthly' then 15 when 'growth_monthly' then 40 when 'pro_monthly' then 100 else 0 end)
   order by case when plan_code in ('starter_monthly','growth_monthly','pro_monthly') then 0 else 1 end,created_at desc,id desc limit 1 for update;
   if not found then raise exception 'This opportunity is locked. Your lead allowance is exhausted. Choose a provider plan or lead pack.'; end if;
   source:=case when ent.plan_code in ('starter_monthly','growth_monthly','pro_monthly') then 'subscription' else 'lead_pack' end;
   update public.subscription_entitlements set qualified_leads_used=qualified_leads_used+1 where id=ent.id;
  end if;
  insert into public.provider_lead_engagements(provider_id,project_id,invitation_id,credit_source,entitlement_id) values(p_provider_id,inv.project_id,inv.id,source,ent.id);
 end if;
 target_status:=case when response_kind='declined' then 'declined' else 'accepted' end;
 insert into public.provider_responses(lead_invitation_id,project_id,provider_id,response_type,arrival_window_start,arrival_window_end,site_visit_fee,estimate_min,estimate_max,estimate_currency,provider_message,valid_until)
 values(inv.id,inv.project_id,inv.provider_id,response_kind,(p_response->>'arrival_window_start')::timestamptz,(p_response->>'arrival_window_end')::timestamptz,(p_response->>'site_visit_fee')::numeric,(p_response->>'estimate_min')::numeric,(p_response->>'estimate_max')::numeric,coalesce(p_response->>'estimate_currency','ZAR'),p_response->>'provider_message',(p_response->>'valid_until')::timestamptz)
 on conflict(lead_invitation_id) do update set response_type=excluded.response_type,arrival_window_start=excluded.arrival_window_start,arrival_window_end=excluded.arrival_window_end,site_visit_fee=excluded.site_visit_fee,estimate_min=excluded.estimate_min,estimate_max=excluded.estimate_max,estimate_currency=excluded.estimate_currency,provider_message=excluded.provider_message,valid_until=excluded.valid_until
 returning id into rid;
 update public.lead_invitations set status=target_status where id=inv.id;
 if response_kind<>'declined' then
  update public.projects set status='responses_received' where id=inv.project_id and status in ('assessment_complete','matching','responses_received');
 end if;
 insert into public.project_status_events(project_id,event_type,actor_type,actor_id,message,event_data)
 values(inv.project_id,case when response_kind='declined' then 'provider_declined' else 'provider_response_received' end,'provider',p_provider_id,case when response_kind='declined' then 'A provider declined the opportunity.' else 'A provider submitted an availability or estimate response.' end,pg_catalog.jsonb_build_object('invitationId',inv.id,'responseId',rid,'responseType',response_kind));
 return pg_catalog.jsonb_build_object('responseId',rid,'projectId',inv.project_id,'invitationStatus',target_status,'creditConsumed',source is not null,'creditSource',source);
end $fn$;
revoke all on function public.save_qualified_provider_response(uuid,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.save_qualified_provider_response(uuid,text,jsonb,integer) to service_role;
commit;