CREATE OR REPLACE FUNCTION public.scp_apply_verified_payment(p_payment_ref text, p_processor_ref text, p_status text, p_paid_cents integer, p_payload jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_provider public.payment_transactions%rowtype; v_customer public.customer_payment_transactions%rowtype; v_event text;
begin
 if nullif(trim(p_payment_ref),'') is null or nullif(trim(p_processor_ref),'') is null or p_paid_cents is null or p_paid_cents<=0 or p_status is null or length(p_status)>40 then raise exception 'Invalid payment notification' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('scp-payfast:'||p_processor_ref,0));
 select * into v_provider from public.payment_transactions where m_payment_id=p_payment_ref for update;
 if found then
  if v_provider.amount_cents<>p_paid_cents or v_provider.currency<>'ZAR' then raise exception 'Payment amount mismatch' using errcode='22023'; end if;
  if exists(select 1 from public.customer_payment_events where payfast_payment_id=p_processor_ref) or exists(select 1 from public.customer_payment_transactions where payfast_payment_id=p_processor_ref) then raise exception 'Processor reference already assigned' using errcode='22023'; end if;
  select m_payment_id into v_event from public.payment_events where payfast_payment_id=p_processor_ref;
  if found then if v_event<>p_payment_ref then raise exception 'Processor reference already assigned' using errcode='22023'; end if; return 'duplicate'; end if;
  if exists(select 1 from public.payment_transactions where payfast_payment_id=p_processor_ref and m_payment_id<>p_payment_ref) then raise exception 'Processor reference already assigned' using errcode='22023'; end if;
  if v_provider.processor_status='COMPLETE' and (p_status<>'COMPLETE' or (v_provider.plan_kind<>'subscription' and v_provider.payfast_payment_id is distinct from p_processor_ref)) then
   if p_status='COMPLETE' then raise exception 'Once-off payment already completed' using errcode='22023'; end if;
   return 'already_complete';
  end if;
  update public.payment_transactions set processor_status=p_status,payfast_payment_id=p_processor_ref,subscription_token=coalesce(nullif(p_payload->>'token',''),subscription_token),processor_payload=p_payload,updated_at=now() where m_payment_id=p_payment_ref;
  if p_status='COMPLETE' then perform public.grant_provider_payment_entitlement(p_payment_ref,p_processor_ref); end if;
  return 'provider_recorded';
 end if;
 select * into v_customer from public.customer_payment_transactions where m_payment_id=p_payment_ref for update;
 if not found then raise exception 'Unknown payment' using errcode='P0002'; end if;
 if v_customer.amount_cents<>p_paid_cents or v_customer.currency<>'ZAR' then raise exception 'Payment amount mismatch' using errcode='22023'; end if;
 if exists(select 1 from public.payment_events where payfast_payment_id=p_processor_ref) or exists(select 1 from public.payment_transactions where payfast_payment_id=p_processor_ref) then raise exception 'Processor reference already assigned' using errcode='22023'; end if;
 select m_payment_id into v_event from public.customer_payment_events where payfast_payment_id=p_processor_ref;
 if found then if v_event<>p_payment_ref then raise exception 'Processor reference already assigned' using errcode='22023'; end if; return 'duplicate'; end if;
 if exists(select 1 from public.customer_payment_transactions where payfast_payment_id=p_processor_ref and m_payment_id<>p_payment_ref) then raise exception 'Processor reference already assigned' using errcode='22023'; end if;
 if v_customer.processor_status='COMPLETE' then
  if p_status<>'COMPLETE' then return 'already_complete'; end if;
  if v_customer.payfast_payment_id is distinct from p_processor_ref then raise exception 'Once-off payment already completed' using errcode='22023'; end if;
 end if;
 update public.customer_payment_transactions set processor_status=p_status,payfast_payment_id=p_processor_ref,processor_payload=p_payload,updated_at=now() where m_payment_id=p_payment_ref;
 if p_status='COMPLETE' and v_customer.user_id is not null then perform public.grant_customer_payment_entitlement(p_payment_ref,p_processor_ref); end if;
 return 'customer_recorded';
end; $function$
;
revoke all on function public.scp_apply_verified_payment(text,text,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.scp_apply_verified_payment(text,text,text,integer,jsonb) to service_role;
