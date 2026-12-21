-- Run only against isolated staging after corresponding migration. All test changes roll back.
begin;
do $qa$
declare h text:=md5(gen_random_uuid()::text)||md5(gen_random_uuid()::text);r jsonb; i int;
begin
 for i in 1..20 loop
  r:=public.scp_reserve_commercial_photo(h,repeat('a',64),'personal_gold_monthly',50000,1);
  if not (r->>'allowed')::boolean then raise exception 'Photo reservation failed at %',i;end if;
  perform public.settle_ai_usage((r->>'reservation_id')::uuid,0,0,0,'synthetic');
 end loop;
 r:=public.scp_reserve_commercial_photo(h,repeat('b',64),'personal_gold_monthly',50000,1);
 if r->>'reason'<>'photo_limit' then raise exception 'Monthly quota not enforced';end if;
 r:=public.scp_reserve_commercial_photo(h,repeat('b',64),'free',50000,1);
 if r->>'reason'<>'entitlement' then raise exception 'Unapproved plan accepted';end if;
end $qa$;
select 'PASS: account usage quota across IP changes and unapproved plan denial' as result;
rollback;