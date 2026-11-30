/** Incremental aggregation of the selected project cohort, not invitation counts. */
export function createCustomerOutcomes(projects) {
  const cohort = new Map(projects.map(project => [project.id, project.status]));
  const invited = new Set(), sent = new Set(), delivered = new Set(), viewed = new Set();
  const responded = new Set(), selected = new Set(), released = new Set(), reported = new Set(), failed = new Set();
  let invitations = 0, failedInvitations = 0;
  return {
    add(invites, responses, matches) {
      for (const invite of invites) {
        if (!cohort.has(invite.project_id)) continue;
        invitations++;
        invited.add(invite.project_id);
        if (invite.sent_at) sent.add(invite.project_id);
        if (invite.delivered_at) delivered.add(invite.project_id);
        if (invite.viewed_at) viewed.add(invite.project_id);
        if (invite.status === 'failed') { failedInvitations++; failed.add(invite.project_id); }
      }
      for (const response of responses) if (cohort.has(response.project_id)) responded.add(response.project_id);
      for (const match of matches) {
        if (!cohort.has(match.project_id)) continue;
        if (match.selected_at) selected.add(match.project_id);
        if (match.contact_released_at) released.add(match.project_id);
        if (match.completion_reported_at) reported.add(match.project_id);
      }
    },
    result() {
      const statuses = [...cohort.values()];
      return {
        submitted: cohort.size, invited: invited.size, sent: sent.size, delivered: delivered.size,
        viewed: viewed.size, responded: responded.size, selected: selected.size, released: released.size,
        reported: reported.size, completed: statuses.filter(status => status === 'completed').length,
        cancelled: statuses.filter(status => status === 'cancelled').length, failedProjects: failed.size,
        invitations, failedInvitations, awaitingAttribution: true,
      };
    },
  };
}
