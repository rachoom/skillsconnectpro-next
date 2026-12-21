import 'server-only';
import { redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { getSupabasePublicConfig, normaliseSupabaseProjectUrl } from '@/services/supabase/config';

// This suite must not touch production records from a Vercel preview.
const stagingOrigin = 'https://bvzsbcpoxdvuvpskavho.supabase.co';

function assertProviderBusinessEnvironment() {
  const publicOrigin = getSupabasePublicConfig().url;
  const adminOrigin = normaliseSupabaseProjectUrl(process.env.SUPABASE_URL ?? publicOrigin);
  if (publicOrigin !== adminOrigin || (process.env.VERCEL_ENV === 'preview' && publicOrigin !== stagingOrigin)) {
    throw new Error('Provider business tools are not configured for this environment.');
  }
}

export async function requireProviderBusinessAccount() {
  assertProviderBusinessEnvironment();
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect('/sign-in?next=/artisan-business/tools');

  const { data: role, error } = await supabase.from('account_roles')
    .select('linked_artisan_id')
    .eq('user_id', user.id)
    .eq('role', 'artisan')
    .eq('status', 'active')
    .not('linked_artisan_id', 'is', null)
    .limit(1)
    .maybeSingle();

  const providerId = Number(role?.linked_artisan_id);
  if (error || !Number.isSafeInteger(providerId) || providerId <= 0) {
    redirect('/artisan-business');
  }
  return { supabase, user, providerId };
}
