-- Isolated acceptance tests. Every fictional record is rolled back.
begin;
select set_config('pm.owner',gen_random_uuid()::text,true),set_config('pm.other',gen_random_uuid()::text,true),set_config('pm.tenant',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at)values(current_setting('pm.owner')::uuid,'pm-'||current_setting('pm.owner')||'@example.invalid',now()),(current_setting('pm.other')::uuid,'pm-'||current_setting('pm.other')||'@example.invalid',now()),(current_setting('pm.tenant')::uuid,'pm-'||current_setting('pm.tenant')||'@example.invalid',now());
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('pm.owner'),true);
select set_config('pm.org',public.business_create('Rollback Property Company','Property management')::text,true);
select public.pm_mutate(current_setting('pm.org')::uuid,'activate','{}');
select set_config('pm.site',(public.pm_mutate(current_setting('pm.org')::uuid,'site','{"name":"Test Court"}')->>'id'),true);
select set_config('pm.unit',(public.pm_mutate(current_setting('pm.org')::uuid,'unit',jsonb_build_object('siteId',current_setting('pm.site'),'name','Unit 1','rentCents',500000))->>'id'),true);
select set_config('pm.person',(public.pm_mutate(current_setting('pm.org')::uuid,'tenant','{"name":"Fictional Tenant","notes":"Private landlord note"}')->>'id'),true);
select set_config('pm.lease',(public.pm_mutate(current_setting('pm.org')::uuid,'tenancy',jsonb_build_object('unitId',current_setting('pm.unit'),'tenantId',current_setting('pm.person'),'startsOn','2026-12-01','rentCents',500000,'dueDay',1))->>'id'),true);
do $$
declare
 o uuid:=current_setting('pm.org')::uuid;
 r uuid; q uuid; alt uuid; invalid_amount numeric;
 payload jsonb:=jsonb_build_object('unitId',current_setting('pm.unit'),'tenancyId',current_setting('pm.lease'),'title','QA synthetic repair','description','QA plumbing','priority','urgent','coordination','assisted');
begin
 r:=(public.pm_mutate(o,'maintenance',payload)->>'id')::uuid;
 q:=public.business_record_quote(o,r,'QA Plumber',825.50,'');
 foreach invalid_amount in array array[825.509,'NaN'::numeric,'Infinity'::numeric] loop
   begin
     perform public.business_record_quote(o,r,'QA Plumber',invalid_amount,'');
     raise exception 'Invalid quote accepted';
   exception when raise_exception then if sqlerrm<>'Valid contractor name and amount required' then raise;end if;end;
 end loop;
 perform public.business_set_request_status(o,r,'cancelled');
 begin
  perform public.business_decide_quote(o,q,'approved',true);
  raise exception 'Stale approval accepted';
 exception when raise_exception then if sqlerrm not like 'This request is closed%' then raise; end if; end;
 if not exists(select 1 from public.business_requests where id=r and status='cancelled' and approved_cost is null)
 or exists(select 1 from public.business_quotes where request_id=r and status='submitted') then raise exception 'Cancelled request changed';end if;
 r:=(public.pm_mutate(o,'maintenance',payload)->>'id')::uuid;
 q:=public.business_record_quote(o,r,'QA Plumber',825.50,'');
 alt:=public.business_record_quote(o,r,'QA Alternate',790,'');
 perform public.business_decide_quote(o,q,'rejected',true);
 if not exists(select 1 from public.business_requests where id=r and status='awaiting_approval') then raise exception 'Lost remaining offer';end if;
 perform public.business_decide_quote(o,alt,'revision_requested',true);
 if not exists(select 1 from public.business_requests where id=r and status='awaiting_quotations') then raise exception 'Stale approval queue';end if;
 q:=public.business_record_quote(o,r,'QA Plumber',825.50,'');
 perform public.business_decide_quote(o,q,'rejected',true);
 if not exists(select 1 from public.business_requests where id=r and status='awaiting_quotations') then raise exception 'Rejected offer stranded';end if;
 q:=public.business_record_quote(o,r,'QA Plumber',825.50,'');
 alt:=public.business_record_quote(o,r,'QA Alternate',840,'');
 perform public.business_decide_quote(o,q,'approved',true);
 if exists(select 1 from public.business_quotes where id=alt and status='submitted') then raise exception 'Stale alternate';end if;
 perform public.business_set_request_status(o,r,'scheduled');
 perform public.business_record_financial(o,r,'invoice',825.50,true);
 begin
   perform public.business_record_financial(o,r,'payment',900,true);
   raise exception 'Overpayment accepted';
 exception when raise_exception then if sqlerrm not like 'Record the invoice first%' then raise;end if;end;
 perform public.business_record_financial(o,r,'payment',300,true);
 begin
   perform public.business_record_financial(o,r,'invoice',250,true);
   raise exception 'Invoice below receipts accepted';
 exception when raise_exception then if sqlerrm not like 'Invoice total is below%' then raise;end if;end;
 if not exists(select 1 from public.business_requests where id=r and invoice_cost-recorded_payment=525.50) then raise exception 'Invalid remainder';end if;
end $$;
reset role;
do $$ declare
 h text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 u uuid;
begin
 u:=(public.reserve_ai_usage(h,h,'day_zero_qa',false,10,1,300,50000,30)->>'reservation_id')::uuid;
 if u is null then raise exception 'No staging test allowance'; end if;
 perform public.settle_ai_usage(u,45,12000,600,'day_zero_qa');
 perform public.settle_ai_usage(u,45,12000,600,'day_zero_qa');
 if not exists(select 1 from public.ai_usage_events where id=u and settled_cents=45) then raise exception 'Clipped cost';end if;
end $$;
rollback;
