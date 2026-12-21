-- Provider Business Suite: atomic lifecycle and accurate invoice balances.
-- Additive and scoped to provider business records only.
create function public.provider_business_guard_quote_insert()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.status <> 'draft' then raise exception 'Quotation must start as draft'; end if;
  return new;
end $$;
create trigger provider_business_quote_insert_guard before insert on public.provider_business_quotes
for each row execute function public.provider_business_guard_quote_insert();

create function public.provider_business_guard_job_insert()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.status <> 'planned' or not exists (
    select 1 from public.provider_business_quotes q
    where q.id=new.quote_id and q.provider_id=new.provider_id and q.status='accepted'
  ) then raise exception 'Job requires an accepted quotation and must start as planned'; end if;
  return new;
end $$;
create trigger provider_business_job_insert_guard before insert on public.provider_business_jobs
for each row execute function public.provider_business_guard_job_insert();

create function public.provider_business_require_job()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.status='accepted' and not exists (
    select 1 from public.provider_business_jobs j where j.quote_id=new.id and j.provider_id=new.provider_id
  ) then raise exception 'Accepted quotation must have a job'; end if;
  return null;
end $$;
create constraint trigger provider_business_accepted_requires_job
after insert or update on public.provider_business_quotes deferrable initially deferred
for each row execute function public.provider_business_require_job();

create function public.provider_business_accept_quote(p_provider_id integer,p_quote_id uuid,p_scheduled_for date default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_status text; v_job_id uuid;
begin
  select q.status into v_status from public.provider_business_quotes q
    where q.id=p_quote_id and q.provider_id=p_provider_id for update;
  if v_status is null or v_status='declined' then raise exception 'Quotation unavailable'; end if;
  select j.id into v_job_id from public.provider_business_jobs j
    where j.quote_id=p_quote_id and j.provider_id=p_provider_id;
  if v_job_id is not null then return v_job_id; end if;
  if v_status <> 'accepted' then
    update public.provider_business_quotes set status='accepted' where id=p_quote_id and provider_id=p_provider_id;
  end if;
  insert into public.provider_business_jobs(provider_id,quote_id,scheduled_for)
  values(p_provider_id,p_quote_id,p_scheduled_for) returning id into v_job_id;
  return v_job_id;
end $$;

alter table public.provider_business_invoices add column paid_cents bigint not null default 0;
update public.provider_business_invoices i set paid_cents=coalesce((
 select sum(p.amount_cents) from public.provider_business_payments p where p.invoice_id=i.id and p.provider_id=i.provider_id
),0);
alter table public.provider_business_invoices add constraint provider_business_invoice_paid_valid
check (paid_cents>=0 and paid_cents<=amount_cents);
revoke insert on public.provider_business_invoices from authenticated;
grant insert (id,provider_id,job_id,invoice_number,amount_cents,due_on,issued_at) on public.provider_business_invoices to authenticated;

create function public.provider_business_guard_invoice_insert()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.paid_cents<>0 or not exists (
    select 1 from public.provider_business_jobs j join public.provider_business_quotes q
      on q.id=j.quote_id and q.provider_id=j.provider_id
    where j.id=new.job_id and j.provider_id=new.provider_id and j.status='completed'
      and q.status='accepted' and q.total_cents=new.amount_cents
  ) then raise exception 'Invoice must match a completed job and its accepted quotation'; end if;
  return new;
end $$;
create trigger provider_business_invoice_insert_guard before insert on public.provider_business_invoices
for each row execute function public.provider_business_guard_invoice_insert();

-- The trigger-only definer function has no client EXECUTE permission.
-- An atomic conditional UPDATE locks the invoice row; concurrent inserts cannot overpay.
-- The increment rolls back if any payment INSERT constraint or RLS check fails.
create or replace function public.provider_business_check_payment()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if not exists (
    select 1 from public.account_roles a where a.user_id=auth.uid()
    and a.role='artisan' and a.status='active' and a.linked_artisan_id=new.provider_id
  ) then raise exception 'Invoice unavailable'; end if;
  if new.amount_cents<=0 then raise exception 'Payment amount must be positive'; end if;
  update public.provider_business_invoices
    set paid_cents=paid_cents+new.amount_cents
    where id=new.invoice_id and provider_id=new.provider_id
      and new.amount_cents<=amount_cents-paid_cents;
  if not found then raise exception 'Invoice unavailable or payment exceeds outstanding balance'; end if;
  return new;
end $$;

create function public.provider_business_summary(p_provider_id integer)
returns table(customer_count bigint,quote_count bigint,job_count bigint,outstanding_cents numeric)
language sql stable security invoker set search_path='' as $$
  select
    (select count(*) from public.provider_business_customers where provider_id=p_provider_id),
    (select count(*) from public.provider_business_quotes where provider_id=p_provider_id),
    (select count(*) from public.provider_business_jobs where provider_id=p_provider_id),
    (select coalesce(sum(amount_cents-paid_cents),0) from public.provider_business_invoices where provider_id=p_provider_id)
$$;

revoke all on function public.provider_business_guard_quote_insert() from public,anon,authenticated;
revoke all on function public.provider_business_guard_job_insert() from public,anon,authenticated;
revoke all on function public.provider_business_require_job() from public,anon,authenticated;
revoke all on function public.provider_business_guard_invoice_insert() from public,anon,authenticated;
revoke all on function public.provider_business_check_payment() from public,anon,authenticated;
revoke all on function public.provider_business_accept_quote(integer,uuid,date) from public,anon,authenticated;
grant execute on function public.provider_business_accept_quote(integer,uuid,date) to authenticated;
revoke all on function public.provider_business_summary(integer) from public,anon,authenticated;
grant execute on function public.provider_business_summary(integer) to authenticated;
