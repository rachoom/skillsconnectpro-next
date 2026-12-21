-- Run only against isolated staging after corresponding migration. All test changes roll back.
begin;
do $qa$
declare ref uuid:=gen_random_uuid(); ref2 uuid:=gen_random_uuid(); p text:=gen_random_uuid()::text; token text:=gen_random_uuid()::text; expiry timestamptz; b uuid:=gen_random_uuid();
begin
 insert into public.scp_recurring_contracts(reference,buyer_id,subject_type,subject_id,plan_code,amount_cents) values(ref,b,'account',b::text,'personal_gold_monthly',6900),(ref2,b,'property',gen_random_uuid()::text,'property_gold',39900);
 begin perform public.scp_apply_recurring_sandbox_payment(ref,p,'COMPLETE',1,0,1,token);raise exception 'Amount mismatch accepted';exception when sqlstate '22023' then null;end;
 if public.scp_apply_recurring_sandbox_payment(ref,p,'COMPLETE',6900,100,6800,token)<>'recorded' then raise exception 'Activation failed';end if;
 select paid_through into expiry from public.scp_recurring_contracts where reference=ref;
 if expiry<=now() then raise exception 'No entitlement period';end if;
 if public.scp_apply_recurring_sandbox_payment(ref,p,'COMPLETE',6900,100,6800,token)<>'duplicate' then raise exception 'Duplicate failed';end if;
 if (select paid_through from public.scp_recurring_contracts where reference=ref)<>expiry then raise exception 'Duplicate extended contract';end if;
 begin perform public.scp_apply_recurring_sandbox_payment(ref2,p,'COMPLETE',39900,100,39800,gen_random_uuid()::text);raise exception 'Collision accepted';exception when sqlstate '22023' then null;end;
 perform public.scp_apply_recurring_sandbox_payment(ref,p||'r','COMPLETE',6900,100,6800,token);
 if (select paid_through from public.scp_recurring_contracts where reference=ref)<=expiry then raise exception 'Renewal did not extend';end if;
 perform public.scp_apply_recurring_sandbox_payment(ref,p||'f','FAILED',0,0,0,token);
 if (select status from public.scp_recurring_contracts where reference=ref)<>'past_due' then raise exception 'Failure status missing';end if;
 perform public.scp_apply_recurring_sandbox_payment(ref,p||'c','CANCELLED',0,0,0,token);
 if public.scp_apply_recurring_sandbox_payment(ref,p||'late','COMPLETE',6900,100,6800,token)<>'review_cancelled_charge' then raise exception 'Cancelled charge not flagged';end if;
 if (select status from public.scp_recurring_contracts where reference=ref)<>'cancelled' then raise exception 'Cancelled contract reactivated';end if;
 if has_function_privilege('anon','public.scp_apply_recurring_sandbox_payment(uuid,text,text,integer,integer,integer,text)','EXECUTE') then raise exception 'Anon payment RPC available';end if;
end $qa$;
select 'PASS: amount, first activation, duplicate, cross-contract collision, renewal, failure, cancellation and late charge review' as result;
rollback;
