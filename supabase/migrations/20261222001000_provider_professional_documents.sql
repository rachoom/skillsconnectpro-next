-- Professional provider documents. All changes are scoped to provider business records.
create table public.provider_business_document_settings (
  provider_id integer primary key references public.artisans(id) on delete restrict,
  business_name text not null default '' check (char_length(business_name)<=140),
  business_address text not null default '' check (char_length(business_address)<=500),
  business_email text not null default '' check (char_length(business_email)<=254),
  business_phone text not null default '' check (char_length(business_phone)<=50),
  registration_number text not null default '' check (char_length(registration_number)<=80),
  vat_number text not null default '' check (char_length(vat_number)<=80),
  payment_instructions text not null default '' check (char_length(payment_instructions)<=1000),
  quote_terms text not null default '' check (char_length(quote_terms)<=2000),
  invoice_terms text not null default '' check (char_length(invoice_terms)<=2000),
  quote_prefix text not null default 'Q' check (quote_prefix ~ '^[A-Z0-9]{1,12}$'),
  invoice_prefix text not null default 'INV' check (invoice_prefix ~ '^[A-Z0-9]{1,12}$'),
  accent_color text not null default '#D5B146' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  logo_data text not null default '' check (octet_length(logo_data)<=280000 and (logo_data='' or logo_data ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$')),
  updated_at timestamptz not null default now()
);
alter table public.provider_business_document_settings enable row level security;
revoke all on public.provider_business_document_settings from public,anon,authenticated;
grant select,insert on public.provider_business_document_settings to authenticated;
grant update (business_name,business_address,business_email,business_phone,registration_number,vat_number,payment_instructions,quote_terms,invoice_terms,quote_prefix,invoice_prefix,accent_color,logo_data,updated_at) on public.provider_business_document_settings to authenticated;
create policy document_settings_read on public.provider_business_document_settings for select to authenticated using (
 exists(select 1 from public.account_roles a where a.user_id=(select auth.uid()) and a.role='artisan' and a.status='active' and a.linked_artisan_id=provider_id));
create policy document_settings_insert on public.provider_business_document_settings for insert to authenticated with check (
 exists(select 1 from public.account_roles a where a.user_id=(select auth.uid()) and a.role='artisan' and a.status='active' and a.linked_artisan_id=provider_id));
create policy document_settings_update on public.provider_business_document_settings for update to authenticated using (
 exists(select 1 from public.account_roles a where a.user_id=(select auth.uid()) and a.role='artisan' and a.status='active' and a.linked_artisan_id=provider_id))
 with check (exists(select 1 from public.account_roles a where a.user_id=(select auth.uid()) and a.role='artisan' and a.status='active' and a.linked_artisan_id=provider_id));

-- Internal counters and snapshot builders are not API entry points.
create table public.provider_business_document_counters (
 provider_id integer not null references public.artisans(id) on delete restrict,
 kind text not null check(kind in ('quote','invoice')),
 last_number bigint not null default 0 check(last_number>=0),
 primary key(provider_id,kind)
);
alter table public.provider_business_document_counters enable row level security;
revoke all on public.provider_business_document_counters from public,anon,authenticated;

create function public.provider_business_issuer_snapshot(p_provider_id integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
   'name',coalesce(nullif(trim(s.business_name),''),nullif(trim(to_jsonb(a)->>'name'),''),nullif(trim(concat_ws(' ',a.first_name,a.last_name)),''),'Service provider'),
   'address',coalesce(nullif(s.business_address,''),nullif(to_jsonb(a)->>'address',''),nullif(to_jsonb(a)->>'location',''),''),
   'email',coalesce(nullif(s.business_email,''),a.email,''),
   'phone',coalesce(nullif(s.business_phone,''),a.phone,''),
   'registration_number',coalesce(s.registration_number,''),'vat_number',coalesce(s.vat_number,''),
   'payment_instructions',coalesce(s.payment_instructions,''),
   'accent_color',coalesce(s.accent_color,'#D5B146'),'logo_data',coalesce(s.logo_data,'')
 ) from public.artisans a left join public.provider_business_document_settings s on s.provider_id=a.id where a.id=p_provider_id
$$;
revoke all on function public.provider_business_issuer_snapshot(integer) from public,anon,authenticated;

alter table public.provider_business_quotes
 add column quote_number text,
 add column document_date date,
 add column valid_until date,
 add column terms text,
 add column issuer_snapshot jsonb;
update public.provider_business_quotes q set
 quote_number='Q-'||upper(left(q.id::text,12)),
 document_date=(q.created_at at time zone 'Africa/Johannesburg')::date,
 terms='',
 issuer_snapshot=case when q.status<>'draft' then public.provider_business_issuer_snapshot(q.provider_id) else null end;
-- Existing document numbers and issue dates are preserved.
alter table public.provider_business_quotes alter column quote_number set not null,
 alter column document_date set not null, alter column terms set not null;
alter table public.provider_business_quotes add constraint provider_business_quote_number_length check(char_length(trim(quote_number)) between 1 and 60),
 add constraint provider_business_quote_validity check(valid_until is null or valid_until>=document_date),
 add constraint provider_business_quote_terms_length check(char_length(terms)<=2000);
create unique index provider_business_quotes_number_unique on public.provider_business_quotes(provider_id,lower(quote_number));

alter table public.provider_business_invoices add column document_date date, add column terms text, add column issuer_snapshot jsonb;
update public.provider_business_invoices i set document_date=(i.issued_at at time zone 'Africa/Johannesburg')::date,terms='',issuer_snapshot=public.provider_business_issuer_snapshot(i.provider_id);
alter table public.provider_business_invoices alter column document_date set not null, alter column terms set not null, alter column issuer_snapshot set not null;
alter table public.provider_business_invoices drop constraint provider_business_invoices_invoice_number_check;
alter table public.provider_business_invoices add constraint provider_business_invoices_invoice_number_check check(char_length(trim(invoice_number)) between 1 and 60),
 add constraint provider_business_invoice_terms_length check(char_length(terms)<=2000);
create unique index provider_business_invoices_number_case_unique on public.provider_business_invoices(provider_id,lower(invoice_number));

create function public.provider_business_document_number(p_provider_id integer,p_kind text)
returns text language plpgsql security invoker set search_path='' as $$
declare seq bigint; prefix text; candidate text; used boolean; attempts int:=0;
begin
 if p_kind='quote' then
   select quote_prefix into prefix from public.provider_business_document_settings where provider_id=p_provider_id;
   prefix:=coalesce(prefix,'Q');
 elsif p_kind='invoice' then
   select invoice_prefix into prefix from public.provider_business_document_settings where provider_id=p_provider_id;
   prefix:=coalesce(prefix,'INV');
 else raise exception 'Unknown document kind'; end if;
 loop
   insert into public.provider_business_document_counters(provider_id,kind,last_number) values(p_provider_id,p_kind,1)
     on conflict(provider_id,kind) do update set last_number=public.provider_business_document_counters.last_number+1 returning last_number into seq;
   candidate:=prefix||'-'||lpad(seq::text,greatest(5,length(seq::text)),'0');
   if p_kind='quote' then
     select exists(select 1 from public.provider_business_quotes where provider_id=p_provider_id and lower(quote_number)=lower(candidate)) into used;
   else
     select exists(select 1 from public.provider_business_invoices where provider_id=p_provider_id and lower(invoice_number)=lower(candidate)) into used;
   end if;
   if not used then return candidate; end if;
   attempts:=attempts+1;
   if attempts>=1000 then raise exception 'Choose a custom document number'; end if;
 end loop;
end $$;
revoke all on function public.provider_business_document_number(integer,text) from public,anon,authenticated;

-- Trigger-only, explicit owner checks even though the caller also faces RLS.
create function public.provider_business_quote_document_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.account_roles a where a.user_id=auth.uid() and a.role='artisan' and a.status='active' and a.linked_artisan_id=new.provider_id) then
   raise exception 'Quotation unavailable';
 end if;
 if tg_op='INSERT' then
   new.issuer_snapshot:=null;
   new.quote_number:=coalesce(nullif(trim(new.quote_number),''),public.provider_business_document_number(new.provider_id,'quote'));
   new.document_date:=coalesce(new.document_date,(now() at time zone 'Africa/Johannesburg')::date);
   new.terms:=coalesce(new.terms,(select quote_terms from public.provider_business_document_settings where provider_id=new.provider_id),'');
 else
   if old.status<>'draft' and row(new.customer_id,new.title,new.description,new.materials_cents,new.labour_cents,new.travel_cents,new.quote_number,new.document_date,new.valid_until,new.terms)
      is distinct from row(old.customer_id,old.title,old.description,old.materials_cents,old.labour_cents,old.travel_cents,old.quote_number,old.document_date,old.valid_until,old.terms) then
     raise exception 'Finalized quotation cannot be edited';
   end if;
   new.issuer_snapshot:=old.issuer_snapshot;
   if old.status='draft' and new.status<>'draft' then new.issuer_snapshot:=public.provider_business_issuer_snapshot(new.provider_id); end if;
   if old.status='draft' then
     new.quote_number:=coalesce(nullif(trim(new.quote_number),''),public.provider_business_document_number(new.provider_id,'quote'));
   end if;
 end if;
 if new.quote_number !~ '^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,59}$' then raise exception 'Invalid quotation number'; end if;
 return new;
end $$;
create trigger provider_business_quote_document_guard before insert or update on public.provider_business_quotes for each row execute function public.provider_business_quote_document_guard();
revoke all on function public.provider_business_quote_document_guard() from public,anon,authenticated;
revoke insert on public.provider_business_quotes from authenticated;
grant insert (id,provider_id,customer_id,title,description,materials_cents,labour_cents,travel_cents,quote_number,document_date,valid_until,terms) on public.provider_business_quotes to authenticated;
grant update (customer_id,title,description,materials_cents,labour_cents,travel_cents,quote_number,document_date,valid_until,terms) on public.provider_business_quotes to authenticated;

create function public.provider_business_invoice_document_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.account_roles a where a.user_id=auth.uid() and a.role='artisan' and a.status='active' and a.linked_artisan_id=new.provider_id) then
   raise exception 'Invoice unavailable';
 end if;
 new.invoice_number:=coalesce(nullif(trim(new.invoice_number),''),public.provider_business_document_number(new.provider_id,'invoice'));
 if new.invoice_number !~ '^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,59}$' then raise exception 'Invalid invoice number'; end if;
 new.document_date:=coalesce(new.document_date,(now() at time zone 'Africa/Johannesburg')::date);
 if new.due_on is not null and new.due_on<new.document_date then raise exception 'Due date precedes invoice date'; end if;
 new.terms:=coalesce(new.terms,(select invoice_terms from public.provider_business_document_settings where provider_id=new.provider_id),'');
 new.issuer_snapshot:=public.provider_business_issuer_snapshot(new.provider_id);
 return new;
end $$;
create trigger provider_business_invoice_document_guard before insert on public.provider_business_invoices for each row execute function public.provider_business_invoice_document_guard();
revoke all on function public.provider_business_invoice_document_guard() from public,anon,authenticated;
revoke insert (issued_at) on public.provider_business_invoices from authenticated;
grant insert (document_date,terms) on public.provider_business_invoices to authenticated;
