create function public.admin_save_provider_profile(
  p_provider_id integer,
  p_application_id bigint,
  p_revision timestamp without time zone,
  p_profile jsonb
) returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  application public.artisan_applications%rowtype;
  provider public.artisans%rowtype;
  provider_id integer := p_provider_id;
  linked_application_id bigint := p_application_id;
  portfolio text[] := array(select jsonb_array_elements_text(p_profile->'portfolio_urls'));
  published boolean;
  normalized_phone text;
  changed_at timestamp without time zone := timezone('UTC', clock_timestamp());
begin
  if p_application_id is not null then
    select a.* into application from public.artisan_applications a
      where a.id = p_application_id for update;
    if not found or application.status is distinct from (case when provider_id is null then 'pending' else 'awaiting_claim' end) then
      raise exception using errcode = 'P0001', message = 'This application has changed. Refresh the dashboard and open the current record.';
    end if;

    if provider_id is not null and not exists (
      select 1 from public.provider_claim_invites i where i.artisan_id = provider_id
        and i.application_id = p_application_id and i.status in ('pending', 'sent', 'claimed')
    ) then
      raise exception using errcode = 'P0001', message = 'The linked provider has changed. Open the provider from the dashboard.';
    end if;
  end if;

  if provider_id is null then
    if p_application_id is null then
      raise exception using errcode = 'P0001', message = 'A provider or application is required.';
    end if;
    normalized_phone := regexp_replace(regexp_replace(application.phone, '[^0-9]', '', 'g'), '^0', '27');
    perform pg_advisory_xact_lock(hashtextextended('scp-admin-provider:' || normalized_phone, 0));
    if exists (
      select 1 from public.artisans a
        where regexp_replace(regexp_replace(a.phone, '[^0-9]', '', 'g'), '^0', '27') = normalized_phone
    ) then
      raise exception using errcode = 'P0001', message = 'This phone number already belongs to a provider. Find and open the existing profile in the dashboard.';
    end if;

    insert into public.artisans (
      first_name, last_name, name, category, location, phone, bio, image_url, banner_url, portfolio_urls,
      status, approval_status, verified, is_claimed, approved_at, updated_at
    ) values (
      application.first_name, application.last_name, trim(concat_ws(' ', application.first_name, application.last_name)),
      application.trade, application.location, application.phone, p_profile->>'bio', p_profile->>'image_url',
      p_profile->>'banner_url', portfolio, 'active', 'approved', true, false, changed_at, changed_at
    ) returning id into provider_id;
  else
    select a.* into provider from public.artisans a where a.id = provider_id for update;
    if not found or provider.updated_at is distinct from p_revision then
      raise exception using errcode = 'P0001', message = 'This profile has changed. Reload it before saving.';
    end if;

    published := provider.status = 'active' and provider.approval_status = 'approved';
    if published is not true and not (
      provider.status is not distinct from 'draft'
      and coalesce(provider.approval_status, 'pending') in ('pending', 'awaiting_claim', 'claimed_pending_approval')
    ) then
      raise exception using errcode = 'P0001', message = 'This profile is unavailable for approval.';
    end if;

    update public.artisans set
      bio = p_profile->>'bio', image_url = p_profile->>'image_url', banner_url = p_profile->>'banner_url',
      portfolio_urls = portfolio, status = 'active', approval_status = 'approved',
      verified = case when published then provider.verified else true end,
      approved_at = case when published then provider.approved_at else changed_at end, updated_at = changed_at
    where id = provider_id;

    if published is not true then
      if linked_application_id is null then
        select i.application_id into linked_application_id from public.provider_claim_invites i
          where i.artisan_id = provider_id and i.application_id is not null and i.status in ('pending', 'sent', 'claimed')
          order by i.created_at desc limit 1;
      end if;
      update public.provider_claim_invites set
        status = case when status = 'claimed' then 'approved' else 'revoked' end, updated_at = clock_timestamp()
      where artisan_id = provider_id and status in ('pending', 'sent', 'claimed');
    end if;
  end if;

  if linked_application_id is not null then
    update public.artisan_applications set status = 'approved'
      where id = linked_application_id and status in ('pending', 'awaiting_claim');
  end if;
  return provider_id;
end;
$$;

revoke execute on function public.admin_save_provider_profile(integer, bigint, timestamp without time zone, jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_save_provider_profile(integer, bigint, timestamp without time zone, jsonb)
  to service_role;
