import type { AssistantToolResult } from './marketplaceAssistant';
import { getAuthenticatedAccount } from './supabase/server';
import { getSupabaseAdmin } from './supabaseAdmin';
import { effectiveAvailability } from './marketplace/providerAvailabilityPolicy.js';
import { customerProjectStatusLabel } from './marketplace/customerProjectPresentation';

type WorkspaceReply = { text: string; tool: AssistantToolResult };

export async function assistantWorkspaceReply(message: string): Promise<WorkspaceReply | null> {
  const availability = /\b(?:my availability|set (?:me|my status) (?:as |to )?(?:available|unavailable|busy)|mark me (?:available|unavailable|busy)|pause (?:my )?(?:leads|invitations)|am i (?:available|unavailable))\b/i.test(message);
  const drafting = /\b(?:draft|write|word|compose)\b/i.test(message);
  const opportunities = !drafting && /\b(?:my (?:new |open )?(?:opportunities|leads|invitations)|new (?:opportunities|leads|invitations)|reply to (?:an? |my |the )?(?:opportunity|lead|invitation))\b/i.test(message);
  const application = /\b(?:my (?:provider )?application|have i been approved|check my provider approval)\b/i.test(message);
  const customerProjects = /\b(?:my projects|(?:status|track) (?:of )?my (?:project|request)|where is my (?:project|request))\b/i.test(message);
  if (!availability && !opportunities && !application && !customerProjects) return null;

  try {
    const { supabase, user } = await getAuthenticatedAccount();
    if (customerProjects) {
      if (!user) return {
        text: 'Open My Projects to sign in and see your saved requests. For a guest request, use the secure project link you received.',
        tool: { actions: ['projects'] },
      };
      const { data, error } = await supabase.from('projects').select('id,title,status').eq('customer_id', user.id)
        .order('updated_at', { ascending: false }).limit(5);
      if (error) throw error;
      const projects = (data ?? []).map(project => ({
        id: project.id, title: project.title, status: customerProjectStatusLabel(project.status),
      }));
      return {
        text: projects.length ? 'Here are the latest updates on your saved requests. Open a project to see replies and next steps.'
          : 'There are no saved projects on this account yet. If you submitted a guest request, use its secure project link.',
        tool: { actions: ['projects'], projects },
      };
    }
    if (!user) return {
      text: 'Sign in with your provider account to access your opportunities and availability.',
      tool: { actions: ['providerSignIn'] },
    };
    if (application) {
      const { data, error } = await supabase.from('artisan_applications').select('status').eq('user_id', user.id)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      const messages: Record<string, string> = {
        pending: 'Your most recent provider application is awaiting review.',
        approved: 'Your most recent provider application is approved. Open your workspace to check your provider access.',
        rejected: 'Your most recent provider application was not approved. Open your workspace to see the next steps.',
      };
      return {
        text: data ? (messages[data.status] || 'Open your provider workspace to check your application.') : 'I couldn’t find a provider application linked to this account.',
        tool: { actions: data ? ['business'] : ['join', 'business'] },
      };
    }
    const { data: role, error: roleError } = await supabase.from('account_roles')
      .select('linked_artisan_id').eq('user_id', user.id).eq('role', 'artisan').eq('status', 'active')
      .not('linked_artisan_id', 'is', null).limit(1).maybeSingle();
    if (roleError) throw roleError;
    const providerId = Number(role?.linked_artisan_id);
    const admin = getSupabaseAdmin();
    const profile = Number.isSafeInteger(providerId) && providerId > 0
      ? await admin.from('artisans').select('id').eq('id', providerId)
        .eq('status', 'active').eq('approval_status', 'approved').maybeSingle()
      : null;
    if (profile?.error) throw profile.error;
    if (!profile?.data) return {
      text: 'This account needs an active, approved provider profile to access business tools. You can check your provider account or start an application.',
      tool: { actions: ['business', 'join'] },
    };

    if (availability) {
      const { data, error } = await admin.from('provider_availability')
        .select('availability_status, available_until').eq('provider_id', providerId).maybeSingle();
      if (error) throw error;
      const status = effectiveAvailability(data);
      const label = status === 'unknown' ? 'not confirmed' : status.replaceAll('_', ' ');
      return {
        text: `Your current availability is “${label}”. Open your settings to choose and save an update.`,
        tool: { actions: ['availability', 'business'] },
      };
    }

    const { data, error } = await admin.from('lead_invitations')
      .select('id, project_id, response_deadline')
      .eq('provider_id', providerId).in('status', ['sent', 'delivered', 'viewed'])
      .or(`response_deadline.is.null,response_deadline.gt.${new Date().toISOString()}`)
      .order('created_at', { ascending: false }).limit(12);
    if (error) throw error;
    const invitations = data ?? [];
    if (!invitations.length) return {
      text: 'You have no open invitations right now. Your workspace also shows earlier opportunities and replies.',
      tool: { actions: ['business'] },
    };
    const { data: projects, error: projectError } = await admin.from('projects').select('id, title')
      .in('id', invitations.map(invitation => invitation.project_id))
      .not('status', 'in', '(provider_selected,contact_released,in_progress,completed,cancelled,unfulfilled)');
    if (projectError) throw projectError;
    const titles = new Map(projects?.map(project => [project.id, project.title]));
    const items = invitations.flatMap(invitation => {
      const title = titles.get(invitation.project_id);
      return title ? [{ id: invitation.id, title, deadline: invitation.response_deadline }] : [];
    }).slice(0, 5);
    return {
      text: items.length ? 'Here are your latest open invitations. Open one to review the job and send your reply from its workspace.'
        : 'I couldn’t find an open invitation for a job still accepting replies. You can check your full history in your workspace.',
      tool: { actions: ['business'], opportunities: items },
    };
  } catch {
    console.warn('[assistant] Account workspace lookup failed.');
    if (customerProjects) return {
      text: 'I can’t check your project status right now. Try opening My Projects directly.',
      tool: { actions: ['projects'] },
    };
    return {
      text: 'I can’t check your provider account right now. Try opening your workspace directly.',
      tool: { actions: ['business'] },
    };
  }
}
