// Private provider performance metrics. No billing or routing side effects.
export function providerPerformance(invites, responses, matches, { since, now = Date.now() }) {
  const lower = Date.parse(since);
  const inWindow = value => {
    const time = Date.parse(value || '');
    return Number.isFinite(time) && time >= lower && time <= now;
  };
  const responseByInvitation = new Map();
  for (const response of responses) {
    if (!inWindow(response.created_at)) continue;
    const previous = responseByInvitation.get(response.lead_invitation_id);
    if (!previous || Date.parse(response.created_at) < Date.parse(previous.created_at)) {
      responseByInvitation.set(response.lead_invitation_id, response);
    }
  }
  let received = 0, answered = 0, overdue = 0, pending = 0, timeTotal = 0, timeSamples = 0;
  const seen = new Set();
  for (const invite of invites) {
    if (seen.has(invite.id) || !inWindow(invite.created_at)) continue;
    seen.add(invite.id);
    const response = responseByInvitation.get(invite.id);
    const confirmed = Boolean(response || invite.delivered_at || invite.viewed_at ||
      ['delivered', 'viewed', 'accepted', 'declined'].includes(invite.status));
    if (!confirmed) continue;
    received++;
    if (response || ['accepted', 'declined'].includes(invite.status)) {
      answered++;
      const start = Date.parse(invite.delivered_at || invite.sent_at || '');
      const end = Date.parse(response?.created_at || '');
      if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
        timeTotal += (end - start) / 60000;
        timeSamples++;
      }
    } else if (!['cancelled', 'failed'].includes(invite.status)) {
      const deadline = Date.parse(invite.response_deadline || '');
      if (Number.isFinite(deadline) && deadline <= now) overdue++;
      else if (['sent', 'delivered', 'viewed'].includes(invite.status)) pending++;
    }
  }
  const observed = answered + overdue;
  const selected = new Set(matches.filter(m => inWindow(m.selected_at)).map(m => m.project_id)).size;
  const completed = new Set(matches.filter(m => m.status === 'completed' && inWindow(m.completion_reported_at)).map(m => m.project_id)).size;
  return { received, answered, overdue, pending, observed, responseRate: observed ? Math.round(answered / observed * 100) : null,
    averageMinutes: timeSamples ? Math.round(timeTotal / timeSamples) : null, timeSamples, selected, completed };
}

export function formatResponseTime(minutes) {
  if (minutes === null) return 'Not yet';
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return minutes + ' min';
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm';
  return Math.floor(minutes / 1440) + 'd ' + Math.floor(minutes % 1440 / 60) + 'h';
}
