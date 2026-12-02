create or replace function public.admin_save_provider_profile(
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
  v_application public.artisan_applications%rowtype;
  v_provider public.artisans%rowtype;
  v_provider_id integer := p_provider_id;
  v_linked_application_id bigint := p_application_id;
  v_portfolio text[] := array(select jsonb_array_elements_text(p_profile->'portfolio_urls'));
  v_published boolean;
  v_normalized_phone text;
  v_changed_at timestamp without time zone := timezone('UTC', clock_timestamp());
begin
  if p_application_id is not null then
    select a.* into v_application from public.artisan_applications a
      where a.id = p_application_id for update;
    if not found or v_application.status is distinct from (case when v_provider_id is null then 'pending' else 'awaiting_claim' end) then
      raise exception using errcode = 'P0001', message = 'This application has changed. Refresh the dashboard and open the current record.';
    end if;

    if v_provider_id is not null and not exists (
      select 1 from public.provider_claim_invites i where i.artisan_id = v_provider_id
        and i.application_id = p_application_id and i.status in ('pending', 'sent', 'claimed')
    ) then
      raise exception using errcode = 'P0001', message = 'The linked provider has changed. Open the provider from the dashboard.';
    end if;
  end if;

  if v_provider_id is null then
    if p_application_id is null then
      raise exception using errcode = 'P0001', message = 'A provider or application is required.';
    end if;
    v_normalized_phone := regexp_replace(regexp_replace(v_application.phone, '[^0-9]', '', 'g'), '^0', '27');
    perform pg_advisory_xact_lock(hashtextextended('scp-admin-provider:' || v_normalized_phone, 0));
    if exists (
      select 1 from public.artisans a
        where regexp_replace(regexp_replace(a.phone, '[^0-9]', '', 'g'), '^0', '27') = v_normalized_phone
    ) then
      raise exception using errcode = 'P0001', message = 'This phone number already belongs to a provider. Find and open the existing profile in the dashboard.';
    end if;

    insert into public.artisans (
      first_name, last_name, name, category, location, phone, bio, image_url, banner_url, portfolio_urls,
      status, approval_status, verified, is_claimed, approved_at, updated_at
    ) values (
      v_application.first_name, v_application.last_name, trim(concat_ws(' ', v_application.first_name, v_application.last_name)),
      v_application.trade, v_application.location, v_application.phone, p_profile->>'bio', p_profile->>'image_url',
      p_profile->>'banner_url', v_portfolio, 'active', 'approved', true, false, v_changed_at, v_changed_at
    ) returning id into v_provider_id;
  else
    select a.* into v_provider from public.artisans a where a.id = v_provider_id for update;
    if not found or v_provider.updated_at is distinct from p_revision then
      raise exception using errcode = 'P0001', message = 'This profile has changed. Reload it before saving.';
    end if;

    v_published := v_provider.status = 'active' and v_provider.approval_status = 'approved';
    if v_published is not true and not (
      v_provider.status is not distinct from 'draft'
      and coalesce(v_provider.approval_status, 'pending') in ('pending', 'awaiting_claim', 'claimed_pending_approval')
    ) then
      raise exception using errcode = 'P0001', message = 'This profile is unavailable for approval.';
    end if;

    update public.artisans as a set
      bio = p_profile->>'bio', image_url = p_profile->>'image_url', banner_url = p_profile->>'banner_url',
      portfolio_urls = v_portfolio, status = 'active', approval_status = 'approved',
      verified = case when v_published then v_provider.verified else true end,
      approved_at = case when v_published then v_provider.approved_at else v_changed_at end, updated_at = v_changed_at
    where a.id = v_provider_id;

    if v_published is not true then
      if v_linked_application_id is null then
        select i.application_id into v_linked_application_id from public.provider_claim_invites i
          where i.artisan_id = v_provider_id and i.application_id is not null and i.status in ('pending', 'sent', 'claimed')
          order by i.created_at desc limit 1;
      end if;
      update public.provider_claim_invites as i set
        status = case when i.status = 'claimed' then 'approved' else 'revoked' end, updated_at = clock_timestamp()
      where i.artisan_id = v_provider_id and i.status in ('pending', 'sent', 'claimed');
    end if;
  end if;

  if v_linked_application_id is not null then
    update public.artisan_applications as a set status = 'approved'
      where a.id = v_linked_application_id and a.status in ('pending', 'awaiting_claim');
  end if;
  return v_provider_id;
end;
$$;

revoke execute on function public.admin_save_provider_profile(integer, bigint, timestamp without time zone, jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_save_provider_profile(integer, bigint, timestamp without time zone, jsonb)
  to service_role;
