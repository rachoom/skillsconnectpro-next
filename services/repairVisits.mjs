import { businessToday } from './businessBookingDate.mjs';

// Count appointments, even if one repair needs several visits.
// Pass only dates to the portfolio. Keep internal booking fields out of client data.
/**
 * @template {{id:string,status?:string}} T
 * @param {T[]} requests
 * @param {{request_id:string,status:string,starts_at:string}[]} bookings
 * @param {string} [today]
 */
export function withVisitDays(requests, bookings, today = businessToday()) {
  /** @type {Map<string, string[]>} */
  const byRequest = new Map();
  for (const visit of bookings) {
    if (visit.status !== 'confirmed') continue;
    const start = Date.parse(visit.starts_at);
    if (!Number.isFinite(start)) continue;
    const day = businessToday(start);
    if (day < today) continue;
    const dates = byRequest.get(visit.request_id) || [];
    dates.push(day);
    byRequest.set(visit.request_id, dates);
  }
  return requests.map(request => ({
    ...request,
    visit_days: ['cancelled', 'closed', 'completed'].includes(request.status || '')
      ? [] : (byRequest.get(request.id) || []).sort(),
  }));
}

/** @param {string[]} [days] */
export function visitLabel(days = []) {
  if (!days.length) return '';
  const fmt = new Intl.DateTimeFormat('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium' });
  return 'Confirmed ' + (days.length === 1 ? 'visit' : 'visits') + ' · ' +
    days.map(day => fmt.format(new Date(day + 'T00:00:00+02:00'))).join(', ');
}
