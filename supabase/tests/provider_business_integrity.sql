-- Staging-only regression test. All rows are synthetic and rolled back.
begin;
insert into auth.users (id,aud,role,email,raw_app_meta_data,raw_user_meta_data)
values
 ('c3b00000-0000-4000-8000-000000000001','authenticated','authenticated','scp-provider-test-a@example.invalid','{}','{}'),
 ('c3b00000-0000-4000-8000-000000000002','authenticated','authenticated','scp-provider-test-b@example.invalid','{}','{}');
insert into public.artisans(id,first_name,last_name,phone) overriding system value values
 (2147483600,'Synthetic','Provider A','TEST-PROVIDER-A'),
 (2147483601,'Synthetic','Provider B','TEST-PROVIDER-B');
insert into public.account_roles(user_id,role,status,linked_artisan_id) values
 ('c3b00000-0000-4000-8000-000000000001','artisan','active',2147483600),
 ('c3b00000-0000-4000-8000-000000000002','artisan','active',2147483601)
on conflict (user_id,role) do update set status='active',linked_artisan_id=excluded.linked_artisan_id;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub','c3b00000-0000-4000-8000-000000000001',true); end $$;
do $$
declare
  c uuid; q uuid; j uuid; j2 uuid; i uuid;
  p uuid := 'c3b00000-0000-4000-8000-000000000003';
  v numeric; blocked boolean; s record;
begin
  insert into public.provider_business_customers(provider_id,name) values(2147483600,'Test Customer') returning id into c;
  insert into public.provider_business_quotes(provider_id,customer_id,title,materials_cents,labour_cents,travel_cents)
    values(2147483600,c,'Testing service',20000,50000,30000) returning id into q;
  select total_cents into v from public.provider_business_quotes where id=q;
  if v<>100000 then raise exception 'Quote total incorrect'; end if;

  blocked:=false;
  begin
    insert into public.provider_business_jobs(provider_id,quote_id) values(2147483600,q);
  exception when others then
    if sqlerrm like '%requires an accepted quotation%' then blocked:=true; else raise; end if;
  end;
  if not blocked then raise exception 'Unaccepted quote was converted to job'; end if;

  blocked:=false;
  begin
    update public.provider_business_quotes set status='accepted' where id=q;
    set constraints provider_business_accepted_requires_job immediate;
  exception when others then
    if sqlerrm like '%must have a job%' then blocked:=true; else raise; end if;
  end;
  if not blocked then raise exception 'Non-atomic acceptance allowed'; end if;
  set constraints provider_business_accepted_requires_job deferred;

  j:=public.provider_business_accept_quote(2147483600,q,current_date);
  j2:=public.provider_business_accept_quote(2147483600,q,current_date);
  if j is null or j<>j2 then raise exception 'Acceptance retry created another job'; end if;
  set constraints provider_business_accepted_requires_job immediate;

  blocked:=false;
  begin
    insert into public.provider_business_invoices(provider_id,job_id,invoice_number,amount_cents) values(2147483600,j,'TEST-001',100000);
  exception when others then
    if sqlerrm like '%must match a completed job%' then blocked:=true; else raise; end if;
  end;
  if not blocked then raise exception 'Premature invoice allowed'; end if;

  update public.provider_business_jobs set status='completed',completed_at=now() where id=j;
  blocked:=false;
  begin
    insert into public.provider_business_invoices(provider_id,job_id,invoice_number,amount_cents) values(2147483600,j,'TEST-002',99999);
  exception when others then
    if sqlerrm like '%must match a completed job%' then blocked:=true; else raise; end if;
  end;
  if not blocked then raise exception 'Incorrect invoice amount allowed'; end if;

  insert into public.provider_business_invoices(provider_id,job_id,invoice_number,amount_cents) values(2147483600,j,'TEST-003',100000) returning id into i;
  insert into public.provider_business_payments(id,provider_id,invoice_id,amount_cents,method) values(p,2147483600,i,30000,'cash');
  blocked:=false;
  begin
    insert into public.provider_business_payments(id,provider_id,invoice_id,amount_cents,method) values(p,2147483600,i,30000,'cash');
  exception when unique_violation then blocked:=true;
  end;
  if not blocked then raise exception 'Duplicate payment ID allowed'; end if;
  select paid_cents into v from public.provider_business_invoices where id=i;
  if v<>30000 then raise exception 'Duplicate payment affected balance'; end if;
  blocked:=false;
  begin
    insert into public.provider_business_payments(provider_id,invoice_id,amount_cents,method) values(2147483600,i,70001,'cash');
  exception when others then
    if sqlerrm like '%exceeds outstanding%' then blocked:=true; else raise; end if;
  end;
  if not blocked then raise exception 'Overpayment allowed'; end if;
  select * into s from public.provider_business_summary(2147483600);
  if s.customer_count<>1 or s.quote_count<>1 or s.job_count<>1 or s.outstanding_cents<>70000 then raise exception 'Summary mismatch'; end if;
  insert into public.provider_business_payments(provider_id,invoice_id,amount_cents,method) values(2147483600,i,70000,'bank_transfer');
  select * into s from public.provider_business_summary(2147483600);
  if s.outstanding_cents<>0 then raise exception 'Fully paid invoice balance incorrect'; end if;
  blocked:=false;
  begin
    update public.provider_business_invoices set paid_cents=0 where id=i;
  exception when insufficient_privilege then blocked:=true;
  end;
  if not blocked then raise exception 'Provider can overwrite paid balance'; end if;
  blocked:=false;
  begin
    delete from public.provider_business_payments where id=p;
  exception when insufficient_privilege then blocked:=true;
  end;
  if not blocked then raise exception 'Provider can delete a payment'; end if;

  perform set_config('request.jwt.claim.sub','c3b00000-0000-4000-8000-000000000002',true);
  if exists(select 1 from public.provider_business_customers where id=c)
   or exists(select 1 from public.provider_business_quotes where id=q)
   or exists(select 1 from public.provider_business_jobs where id=j)
   or exists(select 1 from public.provider_business_invoices where id=i)
   or exists(select 1 from public.provider_business_payments where invoice_id=i) then
    raise exception 'Cross-provider data visible';
  end if;
  select * into s from public.provider_business_summary(2147483600);
  if s.customer_count<>0 or s.quote_count<>0 or s.job_count<>0 or s.outstanding_cents<>0 then raise exception 'Cross-provider summary leak'; end if;
  blocked:=false;
  begin
    insert into public.provider_business_payments(provider_id,invoice_id,amount_cents,method) values(2147483600,i,1,'cash');
  exception when others then
    if sqlerrm='Invoice unavailable' then blocked:=true; else raise; end if;
  end;
  if not blocked then raise exception 'Cross-provider payment allowed'; end if;
  blocked:=false;
  begin
    perform public.provider_business_accept_quote(2147483600,q,current_date);
  exception when others then
    if sqlerrm='Quotation unavailable' then blocked:=true; else raise; end if;
  end;
  if not blocked then raise exception 'Cross-provider acceptance allowed'; end if;
end $$;
set constraints all immediate;
reset role;
rollback;
select 'PASS: workflow, amount checks, retry safety, access isolation and rollback' as result,
(select count(*) from public.artisans where id in (2147483600,2147483601)) as synthetic_artisans_remaining,
(select count(*) from auth.users where id in ('c3b00000-0000-4000-8000-000000000001','c3b00000-0000-4000-8000-000000000002')) as synthetic_users_remaining,
(select count(*) from public.provider_business_payments) as payment_records_remaining;