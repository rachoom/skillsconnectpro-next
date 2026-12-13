CREATE OR REPLACE FUNCTION public.scp_local_acquisition_report()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with cohort as (
 select p.id,p.status,p.assessment_payload->'acquisition'->>'campaign' as campaign,
 coalesce(r.classification,'unclassified') as classification,coalesce(r.fulfilment_verified,false) as verified
 from public.projects p left join public.admin_project_reviews r on r.project_id=p.id
 where p.created_at>=now()-interval '30 days' and p.assessment_payload->'acquisition'->>'source'='local_service'
 and p.assessment_payload->'acquisition'->>'campaign' in ('plumbers_springs','electricians_boksburg','builders_benoni','painters_brakpan','contractors_tsakane','cleaners_brakpan','cleaners_benoni','plumbers_brakpan','electricians_springs','tilers_benoni','builders_boksburg','painters_springs')
), rows as (
 select c.campaign,count(*) submitted,count(*) filter(where classification='genuine') genuine,count(*) filter(where classification in ('test','demo')) tests,count(*) filter(where classification='unclassified') unclassified,
 count(*) filter(where exists(select 1 from public.lead_invitations i where i.project_id=c.id)) invited,
 count(*) filter(where exists(select 1 from public.provider_responses r where r.project_id=c.id and r.response_type<>'declined')) responded,
 count(*) filter(where exists(select 1 from public.project_matches m where m.project_id=c.id and m.status<>'cancelled')) selected,
 count(*) filter(where status='completed') completed,count(*) filter(where status='completed' and classification='genuine' and verified) fulfilled
 from cohort c group by c.campaign
)
select jsonb_build_object('checkedAt',now(),'windowDays',30,'campaigns',coalesce((select jsonb_agg(to_jsonb(rows) order by submitted desc,campaign) from rows),'[]'::jsonb));
$function$
;
revoke all on function public.scp_local_acquisition_report() from public,anon,authenticated;
grant execute on function public.scp_local_acquisition_report() to service_role;
