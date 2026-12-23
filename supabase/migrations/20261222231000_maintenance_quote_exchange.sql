-- Explicit, in-app handoff only. Never copies tenant records, contact details or payment instructions.
create table public.maintenance_quote_exchange (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null,
 request_id uuid not null,
 provider_id integer not null references public.artisans(id),
 scope text not null check(char_length(trim(scope)) between 5 and 600),
 created_at timestamptz not null default now(),
 requested_by uuid not null references auth.users(id),
 declined boolean not null default false,
 offer_id uuid unique references public.business_quotes(id),
 document_id uuid unique references public.provider_business_quotes(id),
 invoice_id uuid unique references public.provider_business_invoices(id),
 reviewed_at timestamptz,
 foreign key(request_id,organisation_id) references public.business_requests(id,organisation_id),
 check((offer_id is null)=(document_id is null))
);
create index maintenance_exchange_request on public.maintenance_quote_exchange(request_id,created_at);
create index maintenance_exchange_provider on public.maintenance_quote_exchange(provider_id,created_at);
alter table public.maintenance_quote_exchange enable row level security;
revoke all on public.maintenance_quote_exchange from public,anon,authenticated;

-- Only the selected, linked artisan or a current member can read the shared projection.
create function public.maintenance_exchange_list(p_request uuid,p_provider integer)
returns setof jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'id',x.id,'organisation',o.name,'scope',x.scope,'provider',a.display_name,
   'status',case when r.status in ('closed','cancelled') then r.status
      when x.declined then 'declined' when x.reviewed_at is not null then 'reviewed'
      when x.invoice_id is not null then 'invoice submitted'
      when r.status='completed' and b.status is distinct from 'approved' then 'completed'
      when b.status in ('rejected','revision_requested') then b.status
      when r.preferred_marketplace_provider_id is distinct from x.provider_id then 'withdrawn'
      when b.status is distinct from 'approved' and r.approved_cost is not null then 'not selected'
      else coalesce(b.status,'requested') end,
   'offerId',case when p_provider is null then b.id end,'quoteId',case when p_provider is not null then q.id end,'quoteNumber',q.quote_number,'materials',q.materials_cents,
   'labour',q.labour_cents,'travel',q.travel_cents,'total',q.total_cents,'terms',q.terms,
   'confirmedVisit',case when b.status='approved' and r.status<>'cancelled' then visit.day end,
   'jobId',case when p_provider is not null then j.id end,'jobStatus',j.status,'invoiceNumber',i.invoice_number,'due',i.due_on,
   'invoiceDate',i.document_date,'invoiceTerms',i.terms,
   'canSendInvoice',p_provider is not null and r.status not in ('closed','cancelled')
     and j.status='completed' and x.invoice_id is null
     and exists(select 1 from public.provider_business_invoices inv where inv.job_id=j.id and inv.provider_id=x.provider_id)
 )
 from public.maintenance_quote_exchange x
 join public.business_organisations o on o.id=x.organisation_id
 join public.business_requests r on r.id=x.request_id
 join lateral (select coalesce(nullif(trim(to_jsonb(art)->>'name'),''),nullif(trim(concat_ws(' ',art.first_name,art.last_name)),''),'SCP provider') display_name
   from public.artisans art where art.id=x.provider_id) a on true
 left join public.business_quotes b on b.id=x.offer_id
 left join lateral (
   select (v.starts_at at time zone 'Africa/Johannesburg')::date as day
   from public.business_bookings v
   where v.request_id=x.request_id and v.organisation_id=x.organisation_id
     and v.marketplace_provider_id=x.provider_id and v.status='confirmed'
   order by v.starts_at desc limit 1
 ) visit on true
 left join public.provider_business_quotes q on q.id=x.document_id
 left join public.provider_business_jobs j on j.quote_id=q.id and j.provider_id=x.provider_id
 left join public.provider_business_invoices i on i.id=x.invoice_id
 where auth.uid() is not null and (
   (p_provider is null and x.request_id=p_request and public.business_role(x.organisation_id) in ('owner','manager','finance','coordinator','viewer'))
   or (p_request is null and x.provider_id=p_provider and exists(
     select 1 from public.account_roles l where l.user_id=auth.uid() and l.role='artisan'
     and l.status='active' and l.linked_artisan_id=x.provider_id))
 ) order by x.created_at desc,x.id
$$;

-- Serialise against cancellation, other offers and the existing approval RPC.
create function public.maintenance_exchange_action(p_action text,p_id uuid,p_confirm boolean,p_details jsonb default '{}')
returns uuid language plpgsql security definer set search_path='' as $$
declare
 x public.maintenance_quote_exchange%rowtype;
 r public.business_requests%rowtype;
 i public.provider_business_invoices%rowtype;
 req uuid; org_name text; role_name text; offer_status text; note text; customer uuid;
 m bigint; l bigint; t bigint; amount bigint;
begin
 if auth.uid() is null or p_confirm is distinct from true then raise exception 'Confirmation required'; end if;
 if p_action='invite' then req:=p_id;
 else select request_id into req from public.maintenance_quote_exchange where id=p_id; end if;
 select * into r from public.business_requests where id=req for update;
 if not found then raise exception 'Exchange unavailable';end if;
 role_name:=coalesce(public.business_role(r.organisation_id),'');
 if p_action='invite' then
   if role_name not in ('owner','manager','coordinator') then raise exception 'Exchange unavailable';end if;
   if r.status not in ('request_received','assessment_required','contractor_sourcing','awaiting_quotations','awaiting_approval')
     or r.approved_cost is not null then raise exception 'Request is no longer open for offers'; end if;
   if r.preferred_marketplace_provider_id is null or r.preferred_marketplace_provider_id is distinct from (p_details->>'provider')::integer
    or not exists(select 1 from public.artisans a join public.account_roles ar on ar.linked_artisan_id=a.id
      where a.id=r.preferred_marketplace_provider_id and a.status='active' and a.approval_status='approved'
      and ar.status='active' and ar.role='artisan') then raise exception 'Select a linked, approved provider'; end if;
   if exists(select 1 from public.maintenance_quote_exchange e left join public.business_quotes b on b.id=e.offer_id
      where e.request_id=r.id and e.provider_id=r.preferred_marketplace_provider_id and not e.declined
      and (e.offer_id is null or b.status in ('submitted','approved'))) then raise exception 'Quotation already requested';end if;
   insert into public.maintenance_quote_exchange(organisation_id,request_id,provider_id,scope,requested_by)
     values(r.organisation_id,r.id,r.preferred_marketplace_provider_id,trim(p_details->>'scope'),auth.uid()) returning * into x;
   update public.business_requests set status=case when status='awaiting_approval' then status else 'awaiting_quotations' end,
     updated_at=now() where id=r.id;
   note:='In-app quotation requested from '||r.preferred_marketplace_provider_name;
 else
   select * into x from public.maintenance_quote_exchange where id=p_id for update;
   if not found then raise exception 'Exchange unavailable';end if;
   if p_action='review' then
     if role_name not in ('owner','finance') then raise exception 'Exchange unavailable';end if;
   elsif not exists(select 1 from public.account_roles ar join public.artisans a on a.id=ar.linked_artisan_id
     where ar.user_id=auth.uid() and ar.role='artisan' and ar.status='active' and a.id=x.provider_id
       and a.status='active' and a.approval_status='approved') then raise exception 'Exchange unavailable';end if;
   if r.status in ('cancelled','closed') or x.declined or r.preferred_marketplace_provider_id is distinct from x.provider_id
      then raise exception 'Exchange no longer active'; end if;
   if p_action in ('offer','decline') then
     if x.offer_id is not null or r.approved_cost is not null or r.status not in ('awaiting_quotations','awaiting_approval')
       then raise exception 'Request is no longer open for offers'; end if;
     if p_action='decline' then
       update public.maintenance_quote_exchange set declined=true where id=x.id;
       note:='Provider declined the quotation request';
     else
       m:=(p_details->>'materials')::bigint; l:=(p_details->>'labour')::bigint; t:=(p_details->>'travel')::bigint;
       amount:=m+l+t;
       if amount is null or amount not between 1 and 100000000000 or least(m,l,t)<0 then raise exception 'Invalid quotation amount';end if;
       select name into org_name from public.business_organisations where id=r.organisation_id;
       select q.customer_id into customer from public.maintenance_quote_exchange e join public.provider_business_quotes q on q.id=e.document_id
         where e.organisation_id=r.organisation_id and e.provider_id=x.provider_id order by e.created_at desc limit 1;
       if customer is null then
         insert into public.provider_business_customers(provider_id,name) values(x.provider_id,org_name) returning id into customer;
       end if;
       insert into public.provider_business_quotes(provider_id,customer_id,title,description,materials_cents,labour_cents,travel_cents,terms)
         values(x.provider_id,customer,left(x.scope,150),x.scope,m,l,t,coalesce(p_details->>'terms','')) returning id into x.document_id;
       update public.provider_business_quotes set status='sent' where id=x.document_id;
       insert into public.business_quotes(organisation_id,request_id,contractor_name,amount,notes,recorded_by)
         values(r.organisation_id,r.id,r.preferred_marketplace_provider_name,amount/100.0,'Itemised provider quote in the linked request',auth.uid())
         returning id into x.offer_id;
       update public.maintenance_quote_exchange set document_id=x.document_id,offer_id=x.offer_id where id=x.id;
       update public.business_requests set status='awaiting_approval',updated_at=now() where id=r.id;
       note:='Provider submitted an itemised quote for R'||round(amount/100.0,2);
     end if;
   elsif p_action in ('invoice','review') then
     select status into offer_status from public.business_quotes where id=x.offer_id and request_id=r.id;
     if offer_status is distinct from 'approved' then raise exception 'Approval required';end if;
     select inv.* into i from public.provider_business_invoices inv join public.provider_business_jobs j on j.id=inv.job_id
       where j.quote_id=x.document_id and j.status='completed' and inv.provider_id=x.provider_id;
     if not found or i.amount_cents/100.0 is distinct from r.approved_cost then raise exception 'Completed job and matching invoice required';end if;
     if p_action='invoice' then
       if x.invoice_id is not null then raise exception 'Invoice already submitted';end if;
       update public.maintenance_quote_exchange set invoice_id=i.id where id=x.id;
       note:='Provider completed work and submitted invoice '||i.invoice_number||' for review';
     else
       if x.invoice_id is distinct from i.id or x.reviewed_at is not null then raise exception 'No outstanding invoice review';end if;
       if r.invoice_cost is not null and r.invoice_cost<>i.amount_cents/100.0 then raise exception 'Reconcile the existing invoice total first';end if;
       perform public.business_record_financial(r.organisation_id,r.id,'invoice',i.amount_cents/100.0,true);
       update public.maintenance_quote_exchange set reviewed_at=now() where id=x.id;
       note:='Invoice reviewed and recorded. No payment initiated.';
     end if;
   else raise exception 'Invalid exchange action';end if;
 end if;
 insert into public.business_activity(organisation_id,request_id,actor_id,event_type,detail)
   values(r.organisation_id,r.id,auth.uid(),case when p_action='offer' then 'quote_recorded' else 'exchange_'||p_action end,note);
 return x.id;
end $$;

-- A conventional manual acceptance must never bypass a linked manager decision.
create function public.check_exchange_job() returns trigger language plpgsql security definer set search_path='' as $$
declare e public.maintenance_quote_exchange%rowtype;
begin
 select * into e from public.maintenance_quote_exchange where document_id=new.quote_id;
 if found then
   perform 1 from public.business_requests r join public.business_quotes b on b.request_id=r.id
   where r.id=e.request_id and b.id=e.offer_id and b.status='approved'
     and r.status not in ('cancelled','closed') and r.preferred_marketplace_provider_id=new.provider_id for update of r;
   if not found then raise exception 'Linked manager approval required';end if;
 end if;
 return new;
end $$;
create trigger exchange_approved_job before insert or update of status,scheduled_for,quote_id on public.provider_business_jobs
  for each row execute function public.check_exchange_job();
revoke all on function public.check_exchange_job() from public,anon,authenticated;
revoke all on function public.maintenance_exchange_list(uuid,integer) from public,anon;
revoke all on function public.maintenance_exchange_action(text,uuid,boolean,jsonb) from public,anon;
grant execute on function public.maintenance_exchange_list(uuid,integer) to authenticated;
grant execute on function public.maintenance_exchange_action(text,uuid,boolean,jsonb) to authenticated;

-- Apply the same rules to changes made from the existing request controls.
create function public.check_exchange_request() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.preferred_marketplace_provider_id is distinct from old.preferred_marketplace_provider_id
   and exists(select 1 from public.maintenance_quote_exchange e join public.business_quotes b on b.id=e.offer_id
     where e.request_id=old.id and b.status in ('submitted','approved')) then
   raise exception 'Resolve the linked quotation before reassigning';
 end if;
 if new.invoice_cost is distinct from old.invoice_cost and exists(
   select 1 from public.maintenance_quote_exchange e join public.provider_business_invoices i on i.id=e.invoice_id
   where e.request_id=old.id and e.reviewed_at is not null and new.invoice_cost is distinct from i.amount_cents/100.0
 ) then raise exception 'The reviewed provider invoice fixes this amount';end if;
 if new.status='closed' and old.status is distinct from new.status and exists(
   select 1 from public.maintenance_quote_exchange e where e.request_id=old.id and e.invoice_id is not null and e.reviewed_at is null
 ) then raise exception 'Review the submitted invoice before closing';end if;
 if new.status='closed' and old.status is distinct from new.status and exists(
   select 1 from public.maintenance_quote_exchange e join public.business_quotes b on b.id=e.offer_id
   where e.request_id=old.id and b.status='approved' and e.invoice_id is null
 ) then raise exception 'Wait for the approved provider to submit an invoice before closing';end if;

 -- Revoke outstanding replies in the same transaction. Keep historical visits.
 if new.status in ('cancelled','completed','closed') and old.status is distinct from new.status then
   update public.business_bookings set status='cancelled',response_token_hash=null,
     token_expires_at=null,updated_at=now()
   where request_id=old.id and organisation_id=old.organisation_id
     and (status in ('pending','proposed') or
       (new.status in ('cancelled','closed') and status in ('confirmed','diary') and starts_at>now()));
 end if;
 return new;
end $$;
create trigger exchange_request_transition before update of status,preferred_marketplace_provider_id,invoice_cost on public.business_requests
 for each row execute function public.check_exchange_request();
revoke all on function public.check_exchange_request() from public,anon,authenticated;

-- The same approved provider must be named on a new invitation or confirmation.
create function public.check_exchange_booking() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status not in ('pending','confirmed','proposed','diary') then return new;end if;
 -- A reply already holds the booking row. Do not wait behind a cancellation
 -- that holds the request row and needs to retire this same booking.
 perform 1 from public.business_requests where id=new.request_id and organisation_id=new.organisation_id
   and status not in ('closed','cancelled','completed') for update nowait;
 if not found then raise exception 'This request is no longer open for bookings';end if;
 if new.status='diary' then return new;end if;
 if exists(select 1 from public.maintenance_quote_exchange e join public.business_quotes b on b.id=e.offer_id
    where e.request_id=new.request_id and b.status='approved' and new.marketplace_provider_id is distinct from e.provider_id)
   then raise exception 'Choose the provider on the approved quotation';end if;
 return new;
end $$;
create trigger exchange_booking_recipient before insert or update of status,marketplace_provider_id,contractor_id
 on public.business_bookings for each row execute function public.check_exchange_booking();
revoke all on function public.check_exchange_booking() from public,anon,authenticated;
