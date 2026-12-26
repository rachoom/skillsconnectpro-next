-- A whole-day appointment starts at local midnight. Cancelling a repair today
-- retires that visit until its end. Successful closure preserves today's history.
create or replace function public.check_exchange_request() returns trigger language plpgsql security definer set search_path='' as $$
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
       (status in ('confirmed','diary') and
          ((new.status='cancelled' and ends_at>now()) or
           (new.status='closed' and starts_at>now()))));
 end if;
 return new;
end $$;
