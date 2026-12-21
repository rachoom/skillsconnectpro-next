-- Both status transition functions are trigger-only, not API entry points.
revoke all on function public.provider_business_quote_transition() from public,anon,authenticated;
revoke all on function public.provider_business_job_transition() from public,anon,authenticated;
