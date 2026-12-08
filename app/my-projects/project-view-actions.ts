'use server';

import { redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';

// Only a signed-in user's own display preference is changed.
// This value never controls access to projects or changes workflow state.
async function saveProjectView(reset: boolean): Promise<void> {
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect('/sign-in?next=/my-projects');
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || data.user?.id !== user.id) redirect('/my-projects?view=error');
  const { error } = await supabase.auth.updateUser({
    data: { my_projects_view_baseline: reset ? new Date().toISOString() : null },
  });
  if (error) redirect('/my-projects?view=error');
  redirect(reset ? '/my-projects?view=reset' : '/my-projects?view=restored');
}

export async function resetProjectView(): Promise<void> {
  await saveProjectView(true);
}

export async function restoreProjectView(): Promise<void> {
  await saveProjectView(false);
}
