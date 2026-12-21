import 'server-only';
import { redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';

export async function requireProviderBusinessAccount() {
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
