CREATE OR REPLACE FUNCTION public.scp_provider_referral_report(p_provider_id integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with cohort as (
 select p.id,p.status,a.id provider_id,coalesce(nullif(trim(a.name),''),nullif(trim(concat_ws(' ',a.first_name,a.last_name)),''),'Provider '||a.id::text) provider_name,
 coalesce(r.classification,'unclassified') classification,coalesce(r.fulfilment_verified,false) verified
 from public.projects p join public.artisans a on a.id::text=p.assessment_payload->'acquisition'->>'providerId'
 left join public.admin_project_reviews r on r.project_id=p.id
 where p.created_at>=now()-interval '30 days' and p.assessment_payload->'acquisition'->>'source'='provider_referral'
 and (p_provider_id is null or a.id=p_provider_id)
), rows as (
 select c.provider_id,c.provider_name,count(*) submitted,count(*) filter(where classification='genuine') genuine,count(*) filter(where classification in ('test','demo')) tests,count(*) filter(where classification='unclassified') unclassified,
 count(*) filter(where exists(select 1 from public.lead_invitations i where i.project_id=c.id and i.provider_id=c.provider_id)) invited,
 count(*) filter(where exists(select 1 from public.provider_responses r where r.project_id=c.id and r.provider_id=c.provider_id and r.response_type<>'declined')) responded,
 count(*) filter(where exists(select 1 from public.project_matches m where m.project_id=c.id and m.provider_id=c.provider_id and m.status<>'cancelled')) selected,
 count(*) filter(where status='completed' and classification='genuine' and verified and exists(select 1 from public.project_matches m where m.project_id=c.id and m.provider_id=c.provider_id and m.status='completed')) fulfilled
 from cohort c group by c.provider_id,c.provider_name
)
select jsonb_build_object('checkedAt',now(),'windowDays',30,'providers',coalesce((select jsonb_agg(to_jsonb(rows) order by submitted desc,provider_id) from rows),'[]'::jsonb));
$function$
;
revoke all on function public.scp_provider_referral_report(integer) from public,anon,authenticated;
grant execute on function public.scp_provider_referral_report(integer) to service_role;
