-- Run only against isolated staging after corresponding migration. All test changes roll back.
begin;
do $test$
declare m date:=(date_trunc('month',now() at time zone 'Africa/Johannesburg'))::date; r jsonb; rid uuid; saved integer; held integer; reserve2 jsonb;
begin
 -- Synthetic, rolled back; do not invoke external AI.
 update public.ai_usage_months set settled_cents=39980,reserved_cents=0,budget_cents=50000 where month_start=m;
 if not found then insert into public.ai_usage_months(month_start,settled_cents,reserved_cents,budget_cents) values(m,39980,0,50000); end if;
 r:=public.reserve_ai_usage(repeat('a',64),repeat('b',64),'commercial_qa',false,100,0,60,50000,20);
 if not (r->>'allowed')::boolean then raise exception 'Expected reservation'; end if;
 rid:=(r->>'reservation_id')::uuid;
 if not exists(select 1 from public.scp_ai_budget_alerts where month_start=m and threshold=80) then raise exception 'Missing threshold alert'; end if;
 perform public.settle_ai_usage(rid,35,100,50,'synthetic');
 perform public.settle_ai_usage(rid,35,100,50,'synthetic');
 select settled_cents,reserved_cents into saved,held from public.ai_usage_months where month_start=m;
 if saved<>40015 or held<>0 then raise exception 'Settlement or duplicate failed: % %',saved,held; end if;
 r:=public.reserve_ai_usage(repeat('c',64),repeat('d',64),'commercial_qa',false,100,0,60,50000,20);
 perform public.release_ai_usage((r->>'reservation_id')::uuid);
 select settled_cents,reserved_cents into saved,held from public.ai_usage_months where month_start=m;
 if saved<>40015 or held<>0 then raise exception 'Release failed'; end if;
 update public.ai_usage_months set settled_cents=49990 where month_start=m;
 r:=public.reserve_ai_usage(repeat('e',64),repeat('f',64),'commercial_qa',false,100,0,60,50000,10);
 reserve2:=public.reserve_ai_usage(repeat('1',64),repeat('2',64),'commercial_qa',false,100,0,60,50000,1);
 if not (r->>'allowed')::boolean or reserve2->>'reason'<>'monthly_budget' then raise exception 'Exhaustion failed'; end if;
 if (select count(*) from public.scp_ai_budget_alerts where month_start=m)<>3 then raise exception 'Missing or duplicate alerts'; end if;
 perform public.settle_ai_usage((r->>'reservation_id')::uuid,20,100,50,'synthetic');
 select settled_cents,reserved_cents into saved,held from public.ai_usage_months where month_start=m;
 if saved<>50010 or held<>0 then raise exception 'Overage was clamped'; end if;
 if has_function_privilege('anon','public.reserve_ai_usage(text,text,text,boolean,integer,integer,integer,integer,integer)','EXECUTE') then raise exception 'Anonymous reserve allowed'; end if;
 if has_table_privilege('authenticated','public.scp_ai_budget_requests','INSERT') then raise exception 'Unprivileged budget edit'; end if;
end $test$;
select 'PASS: reservation, release, full settlement, duplicate, exhaustion, overage, alerts and permissions' as result;
rollback;