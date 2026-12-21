-- Separate, sandbox-only subscription records; no live entitlement changes.
begin;
create table public.scp_recurring_contracts (
 reference uuid primary key default gen_random_uuid(),
 buyer_id uuid not null,
 subject_type text not null check(subject_type in ('account','property')),
 subject_id text not null,
 plan_code text not null check(plan_code in ('personal_gold_monthly','property_essential','property_gold','property_executive')),
 amount_cents integer not null check(amount_cents>0),
 currency text not null default 'ZAR' check(currency='ZAR'),
 mode text not null default 'sandbox' check(mode='sandbox'),
 status text not null default 'initiated' check(status in ('initiated','active','past_due','cancelled')),
 processor_token text unique,
 paid_through timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index scp_one_open_contract on public.scp_recurring_contracts(subject_type,subject_id) where status in ('initiated','active','past_due');
create table public.scp_recurring_payment_events (
 processor_ref text not null,
 status text not null check(status in ('COMPLETE','FAILED','CANCELLED')),
 contract_ref uuid not null references public.scp_recurring_contracts(reference),
 gross_cents integer not null check(gross_cents>=0),
 fee_cents integer not null check(fee_cents>=0),
 net_cents integer not null,
 applied boolean not null default false,
 received_at timestamptz not null default now(),
 primary key(processor_ref,status)
);
alter table public.scp_recurring_contracts enable row level security;
alter table public.scp_recurring_payment_events enable row level security;
revoke all on public.scp_recurring_contracts,public.scp_recurring_payment_events from public,anon,authenticated;
grant select,insert,update on public.scp_recurring_contracts,public.scp_recurring_payment_events to service_role;
create function public.scp_apply_recurring_sandbox_payment(p_reference uuid,p_processor_ref text,p_status text,p_gross integer,p_fee integer,p_net integer,p_token text)
returns text language plpgsql set search_path='' as $$
declare c public.scp_recurring_contracts%rowtype; existing uuid;
begin
 if p_reference is null or p_processor_ref is null or length(p_processor_ref) not between 1 and 100 or p_status is null or p_status not in ('COMPLETE','FAILED','CANCELLED') or p_gross is null or p_fee is null or p_net is null or p_gross<0 or p_fee<0 or p_net<>p_gross-p_fee then
  raise exception 'Invalid payment event' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('scp-payfast:'||p_processor_ref,0));
 select * into c from public.scp_recurring_contracts where reference=p_reference for update;
 if not found then raise exception 'Unknown contract' using errcode='P0002'; end if;
 if exists(select 1 from public.payment_events where payfast_payment_id=p_processor_ref) or exists(select 1 from public.customer_payment_events where payfast_payment_id=p_processor_ref) or exists(select 1 from public.payment_transactions where payfast_payment_id=p_processor_ref) or exists(select 1 from public.customer_payment_transactions where payfast_payment_id=p_processor_ref) then raise exception 'Processor collision' using errcode='22023'; end if;
 select contract_ref into existing from public.scp_recurring_payment_events where processor_ref=p_processor_ref limit 1;
 if found and existing<>p_reference then raise exception 'Processor reference collision' using errcode='22023';end if;
 if exists(select 1 from public.scp_recurring_payment_events where processor_ref=p_processor_ref and status=p_status) then return 'duplicate';end if;
 if p_status='COMPLETE' and (p_gross<>c.amount_cents or p_token is null or p_token !~ '^[A-Za-z0-9-]{20,80}$' or (c.processor_token is not null and c.processor_token<>p_token)) then raise exception 'Payment amount or token mismatch' using errcode='22023';end if;
 if p_status<>'COMPLETE' and c.processor_token is not null and p_token is distinct from c.processor_token then raise exception 'Token mismatch' using errcode='22023';end if;
 insert into public.scp_recurring_payment_events(processor_ref,status,contract_ref,gross_cents,fee_cents,net_cents)
 values(p_processor_ref,p_status,p_reference,p_gross,p_fee,p_net);
 if p_status='COMPLETE' then
  -- Never resurrect a cancelled contract; keep unexpected charges visible for review.
  if c.status='cancelled' then return 'review_cancelled_charge'; end if;
  update public.scp_recurring_contracts set processor_token=p_token,status='active',paid_through=greatest(now(),coalesce(paid_through,now()))+interval '1 month',updated_at=now() where reference=p_reference;
 elsif p_status='CANCELLED' then
  update public.scp_recurring_contracts set status='cancelled',updated_at=now() where reference=p_reference;
 elsif c.status<>'cancelled' and not exists(select 1 from public.scp_recurring_payment_events where processor_ref=p_processor_ref and status='COMPLETE') then
  update public.scp_recurring_contracts set status='past_due',updated_at=now() where reference=p_reference;
 end if;
 update public.scp_recurring_payment_events set applied=true where processor_ref=p_processor_ref and status=p_status;
 return 'recorded';
end $$;
revoke all on function public.scp_apply_recurring_sandbox_payment(uuid,text,text,integer,integer,integer,text) from public,anon,authenticated;
grant execute on function public.scp_apply_recurring_sandbox_payment(uuid,text,text,integer,integer,integer,text) to service_role;
commit;
