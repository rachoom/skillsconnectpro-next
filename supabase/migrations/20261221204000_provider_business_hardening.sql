-- Provider business permissions hardening.
-- These records are append-only except for controlled quote/job state transitions.
-- No direct changes to quoted financial amounts or job ownership are authorised.
revoke update on public.provider_business_quotes from authenticated;
revoke update on public.provider_business_jobs from authenticated;
grant update (status) on public.provider_business_quotes to authenticated;
grant update (status, completed_at) on public.provider_business_jobs to authenticated;

create function public.provider_business_quote_transition()
returns trigger language plpgsql security invoker set search_path=public, pg_temp as $$
begin
  if new.status = old.status then return new; end if;
  if old.status = 'draft' and new.status in ('sent','accepted','declined') then return new; end if;
  if old.status = 'sent' and new.status in ('accepted','declined') then return new; end if;
  raise exception 'Quotation status transition not allowed';
end $$;
create trigger provider_business_quote_transition_guard
before update on public.provider_business_quotes
for each row execute function public.provider_business_quote_transition();

create function public.provider_business_job_transition()
returns trigger language plpgsql security invoker set search_path=public, pg_temp as $$
begin
  if (old.status='planned' and new.status in ('in_progress','completed'))
     or (old.status='in_progress' and new.status='completed') then
    if new.status='completed' and new.completed_at is null then raise exception 'Completion timestamp required'; end if;
    return new;
  end if;
  raise exception 'Job status transition not allowed';
end $$;
create trigger provider_business_job_transition_guard
before update on public.provider_business_jobs
for each row execute function public.provider_business_job_transition();

-- Delete and UPDATE remain forbidden for invoices and payment ledger entries.
-- Paid amounts can never be greater than an invoice due to the pre-insert guard.
