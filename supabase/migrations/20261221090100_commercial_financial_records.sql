-- Append-only monthly statement confirmations, distinct from application transactions.
begin;
create table public.scp_commercial_monthly_reconciliations (
 id uuid primary key default gen_random_uuid(),
 month_start date not null check (extract(day from month_start)=1),
 statement_reference text not null check (length(trim(statement_reference)) between 3 and 300),
 gross_collected_cents bigint not null check(gross_collected_cents>=0),
 fees_cents bigint not null check(fees_cents>=0),
 refunds_cents bigint not null check(refunds_cents>=0),
 taxes_cents bigint not null check(taxes_cents>=0),
 outstanding_obligations_cents bigint not null check(outstanding_obligations_cents>=0),
 founding_capital_cents bigint not null check(founding_capital_cents>=0),
 supplier_ai_cents bigint not null check(supplier_ai_cents>=0),
 other_costs_cents bigint not null check(other_costs_cents>=0),
 created_at timestamptz not null default now()
);
create index scp_commercial_month_lookup on public.scp_commercial_monthly_reconciliations(month_start,created_at desc,id);
alter table public.scp_commercial_monthly_reconciliations enable row level security;
revoke all on public.scp_commercial_monthly_reconciliations from public,anon,authenticated;
grant select,insert on public.scp_commercial_monthly_reconciliations to service_role;
commit;
