-- Read-only metadata check. Run on each candidate before role and payment tests.
-- An installed function still needs behavioural tests with the release implementation.
with checks(label,ready) as (
 values
 ('provider directory', (select count(*)=5 from information_schema.columns where table_schema='public'
  and table_name='artisans' and column_name in ('name','first_name','last_name','status','approval_status'))),
 ('booking directory', (select count(*)=3 from information_schema.columns where table_schema='public'
  and table_name='artisans' and column_name in ('category','phone','id'))),
 ('document settings',to_regclass('public.provider_business_document_settings') is not null),
 ('verified payment RPC', to_regprocedure('public.scp_apply_verified_payment(text,text,text,integer,jsonb)') is not null),
 ('usage accounting',exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname='settle_ai_usage'
   and prosrc ilike '%v_actual := p_settled_cents;%')),
 ('existing request selection',exists(select 1 from pg_proc where oid=to_regprocedure('public.business_select_request_contractor(uuid,uuid,uuid,integer)')
   and has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE'))),
 ('exchange table',exists(select 1 from pg_class where oid=to_regclass('public.maintenance_quote_exchange') and relrowsecurity
    and not has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE'))),
 ('exchange access', (select count(*)=2 from pg_proc where oid in (
    to_regprocedure('public.maintenance_exchange_action(text,uuid,boolean,jsonb)'),
    to_regprocedure('public.maintenance_exchange_list(uuid,integer)'))
    and has_function_privilege('authenticated',oid,'EXECUTE')
    and not has_function_privilege('anon',oid,'EXECUTE')))
)
select label,case when ready then 'PRESENT' else 'CHECK REQUIRED' end as result from checks order by label;
