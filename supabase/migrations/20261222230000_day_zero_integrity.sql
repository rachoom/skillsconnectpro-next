-- Existing RPC signatures and execute grants are preserved. No historical totals are rewritten.
create or replace function public.business_set_request_status(p_org uuid,p_request uuid,p_status text)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_old text;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
  if p_status not in ('assessment_required','contractor_sourcing','awaiting_quotations','awaiting_approval',
    'scheduled','in_progress','awaiting_confirmation','completed','closed','cancelled','disputed','on_hold')
    then raise exception 'Invalid status'; end if;
  select status into v_old from public.business_requests where id=p_request and organisation_id=p_org for update;
  if v_old is null then raise exception 'Request unavailable'; end if;
  if v_old in ('closed','cancelled') then raise exception 'This request is closed'; end if;
  if v_old='awaiting_approval' and p_status in ('scheduled','in_progress','awaiting_confirmation','completed','closed')
    then raise exception 'A quotation must be approved first'; end if;
  if p_status in ('scheduled','in_progress','awaiting_confirmation','completed','closed')
    and exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=p_request)
    and not exists(select 1 from public.business_quotes where organisation_id=p_org and request_id=p_request and status='approved')
    then raise exception 'A quotation must be approved first'; end if;
  if p_status='awaiting_approval' and not exists(
    select 1 from public.business_quotes where organisation_id=p_org and request_id=p_request and status='submitted'
  ) then raise exception 'Record a quotation first'; end if;
  if p_status in ('closed','cancelled') then
    update public.business_quotes set status='rejected', decided_at=now(), decided_by=auth.uid()
      where organisation_id=p_org and request_id=p_request and status='submitted';
    if found then
      insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
      values(p_org,p_request,auth.uid(),'quote_rejected','Pending quotations retired because request was ' || p_status);
    end if;
  end if;
  update public.business_requests set status=p_status,updated_at=now() where id=p_request and organisation_id=p_org;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,p_request,auth.uid(),'status_changed',v_old || ' → ' || p_status);
end $$;

create or replace function public.business_record_quote(p_org uuid,p_request uuid,p_contractor_name text,p_amount numeric,p_notes text default '')
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id uuid;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','manager','coordinator') then raise exception 'Permission denied'; end if;
  perform 1 from public.business_requests where id=p_request and organisation_id=p_org and status not in ('closed','cancelled','completed') for update;
  if not found then raise exception 'Request unavailable'; end if;
  if exists(select 1 from public.business_quotes where request_id=p_request and organisation_id=p_org and status='approved')
    then raise exception 'This request already has an approved quotation'; end if;
  if length(trim(coalesce(p_contractor_name,''))) not between 2 and 140 or p_amount is null or p_amount < 0
    or p_amount <> round(p_amount,2) or p_amount::text in ('NaN','Infinity','-Infinity')
    then raise exception 'Valid contractor name and amount required'; end if;
  insert into public.business_quotes(organisation_id,request_id,contractor_name,amount,notes,recorded_by)
    values(p_org,p_request,trim(p_contractor_name),p_amount,left(coalesce(p_notes,''),2000),auth.uid()) returning id into v_id;
  update public.business_requests set status='awaiting_approval',updated_at=now() where id=p_request and organisation_id=p_org;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,p_request,auth.uid(),'quote_recorded','Quotation recorded for approval');
  return v_id;
end $$;

create or replace function public.business_decide_quote(p_org uuid,p_quote uuid,p_decision text,p_confirm boolean)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_quote public.business_quotes%rowtype;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','manager','finance') then raise exception 'Approval permission required'; end if;
  if p_confirm is distinct from true then raise exception 'Explicit confirmation required'; end if;
  if p_decision is null or p_decision not in ('approved','rejected','revision_requested') then raise exception 'Invalid decision'; end if;
  -- Lock request first in every path. Re-read the offer after acquiring the parent lock.
  perform 1 from public.business_requests r
    where r.organisation_id=p_org and r.id=(select q.request_id from public.business_quotes q where q.id=p_quote and q.organisation_id=p_org)
      and r.status not in ('closed','cancelled','completed') for update;
  if not found then raise exception 'This request is closed or unavailable. Refresh before continuing.'; end if;
  select * into v_quote from public.business_quotes where id=p_quote and organisation_id=p_org for update;
  if v_quote.id is null or v_quote.status <> 'submitted' then raise exception 'Quotation is not awaiting approval'; end if;
  if p_decision='approved' and exists(select 1 from public.business_quotes where request_id=v_quote.request_id and status='approved')
    then raise exception 'Another quotation is already approved'; end if;
  update public.business_quotes set status=p_decision,decided_by=auth.uid(),decided_at=now() where id=p_quote;
  if p_decision='approved' then
    update public.business_requests set status='approved',approved_cost=v_quote.amount,updated_at=now()
      where id=v_quote.request_id and organisation_id=p_org;
    update public.business_quotes set status='rejected',decided_at=now(),decided_by=auth.uid()
      where organisation_id=p_org and request_id=v_quote.request_id and status='submitted';
    if found then
      insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
      values(p_org,v_quote.request_id,auth.uid(),'quote_rejected','Remaining offers retired after selection');
    end if;
  elsif not exists (select 1 from public.business_quotes where organisation_id=p_org
    and request_id=v_quote.request_id and status in ('submitted','approved')) then
    update public.business_requests set status='awaiting_quotations', updated_at=now()
      where id=v_quote.request_id and organisation_id=p_org and status='awaiting_approval';
  end if;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,v_quote.request_id,auth.uid(),'quote_' || p_decision,'Quotation ' || replace(p_decision,'_',' '));
end $$;

create or replace function public.business_record_financial(p_org uuid,p_request uuid,p_kind text,p_amount numeric,p_confirm boolean)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_previous numeric; v_invoice numeric; v_paid numeric;
begin
  if coalesce(public.business_role(p_org),'') not in ('owner','finance') then raise exception 'Finance permission required'; end if;
  if p_confirm is distinct from true then raise exception 'Explicit confirmation required'; end if;
  if p_kind not in ('invoice','payment') or p_amount is null or p_amount < 0 then raise exception 'Invalid amount or record type'; end if;
  if p_kind is null or p_amount <> round(p_amount,2) or p_amount::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Use a valid rand amount with at most two decimal places'; end if;
  select invoice_cost, recorded_payment into v_invoice, v_paid from public.business_requests
    where id=p_request and organisation_id=p_org for update;
  if not found then raise exception 'Request unavailable'; end if;
  if p_kind='invoice' then
    if p_amount < coalesce(v_paid,0) then raise exception 'Invoice total is below the recorded payment. Check the payment total first.'; end if;
    v_previous:=v_invoice;
    update public.business_requests set invoice_cost=p_amount,updated_at=now() where id=p_request and organisation_id=p_org;
  else
    if p_amount > coalesce(v_invoice,0) then raise exception 'Record the invoice first. Payment total cannot exceed the invoice.'; end if;
    v_previous:=v_paid;
    update public.business_requests set recorded_payment=p_amount,updated_at=now() where id=p_request and organisation_id=p_org;
  end if;
  insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
    values(p_org,p_request,auth.uid(),p_kind || '_recorded',
      initcap(p_kind) || ' total updated from ' || coalesce(v_previous::text,'not recorded') || ' to ' || p_amount::text || ' ZAR');
end $$;

create or replace function public.settle_ai_usage(
  p_reservation_id uuid,
  p_settled_cents integer,
  p_input_tokens integer,
  p_output_tokens integer,
  p_model text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_event public.ai_usage_events%rowtype;
  v_month date;
  v_actual integer;
begin
  if p_reservation_id is null or p_settled_cents is null or p_input_tokens is null or p_output_tokens is null or p_settled_cents < 0 or p_input_tokens < 0 or p_output_tokens < 0
    or coalesce(length(p_model), 0) > 100 then
    raise exception 'Invalid AI usage settlement';
  end if;
  select * into v_event from public.ai_usage_events where id = p_reservation_id for update;
  if not found then return false; end if;
  if v_event.status <> 'reserved' then return true; end if;
  v_month := (date_trunc('month', v_event.created_at at time zone 'Africa/Johannesburg'))::date;
  perform pg_advisory_xact_lock(hashtextextended('ai_budget:' || v_month::text, 0));
  v_actual := p_settled_cents;
  update public.ai_usage_events
    set status = 'settled', settled_at = now(), settled_cents = v_actual,
        input_tokens = p_input_tokens, output_tokens = p_output_tokens, model = p_model
    where id = p_reservation_id;
  update public.ai_usage_months
    set reserved_cents = greatest(0, reserved_cents - v_event.reserved_cents),
        settled_cents = settled_cents + v_actual, updated_at = now()
    where month_start = v_month;
  return true;
end $$;
