-- Provider Business Suite foundation. Additive: does not change the marketplace,
-- PayFast, business organisations or property-management tables.
-- All monetary amounts are integer cents; recorded payments are declarations,
-- NOT evidence of a gateway settlement.
create extension if not exists pgcrypto;

create table public.provider_business_customers (
  id uuid primary key default gen_random_uuid(),
  provider_id integer not null references public.artisans(id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 140),
  phone text not null default '' check (char_length(phone) <= 50),
  email text not null default '' check (char_length(email) <= 254),
  address text not null default '' check (char_length(address) <= 500),
  created_at timestamptz not null default now(),
  unique (id, provider_id)
);
create index provider_business_customers_owner_idx on public.provider_business_customers (provider_id, created_at desc);

create table public.provider_business_quotes (
  id uuid primary key default gen_random_uuid(),
  provider_id integer not null references public.artisans(id) on delete restrict,
  customer_id uuid not null,
  title text not null check (char_length(trim(title)) between 3 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  materials_cents bigint not null default 0 check (materials_cents >= 0),
  labour_cents bigint not null default 0 check (labour_cents >= 0),
  travel_cents bigint not null default 0 check (travel_cents >= 0),
  total_cents bigint generated always as (materials_cents + labour_cents + travel_cents) stored,
  status text not null default 'draft' check (status in ('draft','sent','accepted','declined')),
  created_at timestamptz not null default now(),
  unique (id, provider_id),
  foreign key (customer_id, provider_id) references public.provider_business_customers(id, provider_id) on delete restrict,
  check (materials_cents + labour_cents + travel_cents > 0),
  check (materials_cents + labour_cents + travel_cents <= 100000000000)
);
create index provider_business_quotes_owner_idx on public.provider_business_quotes (provider_id, created_at desc);

create table public.provider_business_jobs (
  id uuid primary key default gen_random_uuid(),
  provider_id integer not null references public.artisans(id) on delete restrict,
  quote_id uuid not null,
  status text not null default 'planned' check (status in ('planned','in_progress','completed')),
  scheduled_for date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, provider_id),
  unique (quote_id, provider_id),
  foreign key (quote_id, provider_id) references public.provider_business_quotes(id, provider_id) on delete restrict,
  check ((status='completed') = (completed_at is not null))
);
create index provider_business_jobs_owner_idx on public.provider_business_jobs (provider_id, created_at desc);

create table public.provider_business_invoices (
  id uuid primary key default gen_random_uuid(),
  provider_id integer not null references public.artisans(id) on delete restrict,
  job_id uuid not null,
  invoice_number text not null check (char_length(trim(invoice_number)) between 6 and 60),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 100000000000),
  due_on date,
  issued_at timestamptz not null default now(),
  unique (id, provider_id),
  unique (provider_id, job_id),
  unique (provider_id, invoice_number),
  foreign key (job_id, provider_id) references public.provider_business_jobs(id, provider_id) on delete restrict
);
create index provider_business_invoices_owner_idx on public.provider_business_invoices (provider_id, issued_at desc);

create table public.provider_business_payments (
  id uuid primary key default gen_random_uuid(),
  provider_id integer not null references public.artisans(id) on delete restrict,
  invoice_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  method text not null check (method in ('cash','bank_transfer','card','other')),
  reference text not null default '' check (char_length(reference) <= 140),
  received_on date not null default current_date,
  created_at timestamptz not null default now(),
  foreign key (invoice_id, provider_id) references public.provider_business_invoices(id, provider_id) on delete restrict
);
create index provider_business_payments_owner_idx on public.provider_business_payments (provider_id, invoice_id, created_at desc);

-- Payment entry is allowed only while the invoice has an outstanding balance.
-- The advisory transaction lock serialises simultaneous inserts for one invoice.
create function public.provider_business_check_payment()
returns trigger language plpgsql security invoker set search_path=public, pg_temp as $$
declare v_total bigint; v_paid bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.invoice_id::text, 0));
  select amount_cents into v_total from public.provider_business_invoices
    where id=new.invoice_id and provider_id=new.provider_id;
  if v_total is null then raise exception 'Invoice not available'; end if;
  select coalesce(sum(amount_cents),0) into v_paid
    from public.provider_business_payments where invoice_id=new.invoice_id and provider_id=new.provider_id;
  if v_paid + new.amount_cents > v_total then raise exception 'Payment exceeds outstanding balance'; end if;
  return new;
end $$;
revoke all on function public.provider_business_check_payment() from public, anon, authenticated;
create trigger provider_business_payment_guard before insert on public.provider_business_payments
for each row execute function public.provider_business_check_payment();

-- Explicit grants and provider-scoped RLS. No anon reads or writes.
do $$
declare t text; owner_rule text;
begin
  owner_rule := 'exists (select 1 from public.account_roles a
    where a.user_id = (select auth.uid())
      and a.role = ''artisan'' and a.status = ''active''
      and a.linked_artisan_id = provider_id)';
  foreach t in array array[
    'provider_business_customers','provider_business_quotes','provider_business_jobs',
    'provider_business_invoices','provider_business_payments'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert on public.%I to authenticated', t);
    execute format('create policy provider_read on public.%I for select to authenticated using (%s)', t, owner_rule);
    execute format('create policy provider_add on public.%I for insert to authenticated with check (%s)', t, owner_rule);
  end loop;
  foreach t in array array['provider_business_quotes','provider_business_jobs'] loop
    execute format('grant update on public.%I to authenticated', t);
    execute format('create policy provider_change on public.%I for update to authenticated using (%s) with check (%s)', t, owner_rule, owner_rule);
  end loop;
end $$;
