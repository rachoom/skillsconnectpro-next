CREATE OR REPLACE FUNCTION public.scp_commercial_reconciliation()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with provider_events as (
 select e.m_payment_id,e.payfast_payment_id,t.provider_id,t.plan_code,t.plan_kind,t.amount_cents,t.currency from public.payment_events e join public.payment_transactions t using(m_payment_id)
), customer_events as (
 select e.m_payment_id,e.payfast_payment_id,t.amount_cents,t.currency from public.customer_payment_events e join public.customer_payment_transactions t using(m_payment_id)
), allowance as (
 select e.id,e.subject_id,e.plan_code,e.qualified_leads_used,e.qualified_leads_limit,
 (select count(*) from public.provider_lead_allocations a where a.entitlement_id=e.id and (e.plan_code like 'lead_pack_%' or (a.allocated_at>=e.starts_at and (e.ends_at is null or a.allocated_at<e.ends_at)))) as recorded
 from public.subscription_entitlements e where e.subject_type='provider' and e.plan_code in ('starter_monthly','growth_monthly','pro_monthly','lead_pack_4','lead_pack_10','lead_pack_25')
), issues as (
 select 'PROVIDER_ACTIVATION_MISSING' as code,t.m_payment_id as reference from public.payment_transactions t where t.processor_status='COMPLETE' and not exists(select 1 from provider_events e where e.m_payment_id=t.m_payment_id and e.payfast_payment_id=t.payfast_payment_id)
 union all select 'CUSTOMER_ACTIVATION_MISSING',t.m_payment_id from public.customer_payment_transactions t where t.processor_status='COMPLETE' and t.user_id is not null and not exists(select 1 from customer_events e where e.m_payment_id=t.m_payment_id and e.payfast_payment_id=t.payfast_payment_id)
 union all select 'CUSTOMER_SUBSCRIPTION_MISSING',t.m_payment_id from public.customer_payment_transactions t where t.processor_status='COMPLETE' and t.user_id is not null and exists(select 1 from customer_events e where e.m_payment_id=t.m_payment_id) and not exists(select 1 from public.account_subscriptions s where s.payment_reference=t.m_payment_id and s.user_id=t.user_id and s.plan_code=t.plan_code)
 union all select 'PROVIDER_ENTITLEMENT_MISSING',e.m_payment_id from provider_events e where not exists(select 1 from public.subscription_entitlements s where s.subject_type='provider' and s.subject_id=e.provider_id::text and s.plan_code=e.plan_code)
 union all select 'REPLY_ALLOCATION_MISSING',r.lead_invitation_id::text from public.provider_responses r where r.response_type<>'declined' and not exists(select 1 from public.provider_lead_allocations a where a.invitation_id=r.lead_invitation_id)
 union all select 'ALLOCATION_OWNERSHIP_MISMATCH',a.invitation_id::text from public.provider_lead_allocations a join public.lead_invitations i on i.id=a.invitation_id left join public.subscription_entitlements e on e.id=a.entitlement_id where a.provider_id<>i.provider_id or (a.entitlement_id is not null and (e.subject_type<>'provider' or e.subject_id<>a.provider_id::text or (a.allocation_kind='lead_pack') is distinct from (e.plan_code like 'lead_pack_%')))
 union all select 'ALLOWANCE_LEDGER_DIFFERENCE',id::text from allowance where qualified_leads_used<>recorded
 union all select 'ALLOWANCE_OVER_LIMIT',id::text from allowance where qualified_leads_used>coalesce(qualified_leads_limit,case plan_code when 'starter_monthly' then 15 when 'growth_monthly' then 40 when 'pro_monthly' then 100 else 0 end)
 union all select 'PROCESSOR_REFERENCE_COLLISION',p.m_payment_id from provider_events p join customer_events c on p.payfast_payment_id=c.payfast_payment_id
), distinct_issues as (select distinct code,reference from issues)
select jsonb_build_object(
 'checkedAt',now(),
 'providerEvents',(select count(*) from provider_events),
 'customerEvents',(select count(*) from customer_events),
 'providerEventCents',(select coalesce(sum(amount_cents),0) from provider_events where currency='ZAR'),
 'customerEventCents',(select coalesce(sum(amount_cents),0) from customer_events where currency='ZAR'),
 'providerRenewalEvents',(select coalesce(sum(n-1),0) from (select count(*) n from provider_events where plan_kind='subscription' group by m_payment_id) q),
 'guestAwaitingClaim',(select count(*) from public.customer_payment_transactions where processor_status='COMPLETE' and user_id is null),
 'guestClaimExpired',(select count(*) from public.customer_payment_transactions where processor_status='COMPLETE' and user_id is null and claim_expires_at<=now()),
 'allocations',jsonb_build_object('free',(select count(*) from public.provider_lead_allocations where allocation_kind='free'),'legacy',(select count(*) from public.provider_lead_allocations where allocation_kind='legacy'),'subscription',(select count(*) from public.provider_lead_allocations where allocation_kind='subscription'),'lead_pack',(select count(*) from public.provider_lead_allocations where allocation_kind='lead_pack')),
 'issueCount',(select count(*) from distinct_issues),
 'issueGroups',coalesce((select jsonb_agg(jsonb_build_object('code',code,'count',n)) from (select code,count(*) n from distinct_issues group by code order by code) g),'[]'::jsonb),
 'examples',coalesce((select jsonb_agg(to_jsonb(q)) from (select code,reference from distinct_issues order by code,reference limit 30) q),'[]'::jsonb)
);
$function$
;
revoke all on function public.scp_commercial_reconciliation() from public,anon,authenticated;
grant execute on function public.scp_commercial_reconciliation() to service_role;
