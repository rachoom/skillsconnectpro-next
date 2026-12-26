-- Database-only test for the verified callback boundary. No PayFast API calls.
-- Run only in isolated staging, with customer notifications disabled.
begin;
insert into public.artisans(id,first_name,last_name,phone) overriding system value
 values(2147483603,'QA','Rollback','TEST-LEDGER');
do $$
declare
 payment text:='qa-'||gen_random_uuid();
 processor text:='qa-'||gen_random_uuid();
 outcome text;
begin
 if has_function_privilege('anon','public.scp_apply_verified_payment(text,text,text,integer,jsonb)','EXECUTE')
   or has_function_privilege('authenticated','public.scp_apply_verified_payment(text,text,text,integer,jsonb)','EXECUTE')
   or not has_function_privilege('service_role','public.scp_apply_verified_payment(text,text,text,integer,jsonb)','EXECUTE')
   then raise exception 'Wrong payment grant';end if;
 insert into public.payment_transactions(m_payment_id,provider_id,plan_code,plan_kind,amount_cents)
 values(payment,2147483603,'lead_pack_4','lead_pack',500);
 begin
   perform public.scp_apply_verified_payment(payment,processor,'COMPLETE',499,'{}');
   raise exception 'Underpayment accepted';
 exception when invalid_parameter_value then if sqlerrm<>'Payment amount mismatch' then raise; end if; end;
 outcome:=public.scp_apply_verified_payment(payment,processor,'FAILED',500,'{}');
 if outcome is distinct from 'provider_recorded' or exists(select 1 from public.payment_events where m_payment_id=payment)
    or exists(select 1 from public.subscription_entitlements where subject_type='provider' and subject_id='2147483603')
    then raise exception 'Failed event granted access';end if;
 outcome:=public.scp_apply_verified_payment(payment,processor,'COMPLETE',500,'{}');
 if outcome is distinct from 'provider_recorded' then raise exception 'Completion not recorded';end if;
 outcome:=public.scp_apply_verified_payment(payment,processor,'COMPLETE',500,'{}');
 if outcome is distinct from 'duplicate' then raise exception 'Duplicate not identified';end if;
 outcome:=public.scp_apply_verified_payment(payment,processor||'-late','FAILED',500,'{}');
 if outcome is distinct from 'already_complete' then raise exception 'Late failure changed completion';end if;
 if (select count(*) from public.payment_events where m_payment_id=payment)<>1
   or not exists(select 1 from public.subscription_entitlements where subject_type='provider' and subject_id='2147483603'
     and plan_code='lead_pack_4' and status='active' and qualified_leads_limit=4)
   then raise exception 'Expected one complete event and exactly four credits';end if;
end $$;
rollback;
