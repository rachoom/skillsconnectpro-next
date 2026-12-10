const STATUSES = ['available_now','available_today','available_later','unavailable','unknown'];
export function effectiveAvailability(row, now = Date.now()) {
  if (!row || !STATUSES.includes(row.availability_status)) return 'unknown';
  if (row.available_until && Date.parse(row.available_until) <= now) return 'unknown';
  return row.availability_status;
}
export function availabilityUpdate(input, account, now = Date.now()) {
  if (!input || !STATUSES.includes(input.status) || input.status === 'unknown'
    || typeof input.emergency !== 'boolean' || typeof input.planned !== 'boolean') throw new Error('Choose your availability and work preferences.');
  const hours = input.status === 'available_now' ? 1 : input.status === 'available_later' ? 168 : 24;
  let end = now + hours * 3600000;
  if (input.status === 'available_today' || (input.status === 'unavailable' && input.duration === 'today')) {
    const local = new Date(now + 7200000);
    end = Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()+1) - 7200000;
  }
  if (input.status === 'unavailable') {
    if (!['hour','today','tomorrow','manual'].includes(input.duration)) throw new Error('Choose how long to pause new invitations.');
    if (input.duration === 'hour') end = now + 3600000;
    if (input.duration === 'tomorrow') end = now + 86400000;
    if (input.duration === 'manual') {
      if (!account) throw new Error('Sign in to pause until you manually reactivate.');
      end = null;
    }
  }
  return {availability_status:input.status, available_from: new Date(now).toISOString(), available_until:end === null ? null : new Date(end).toISOString(), accepts_emergency_jobs:input.emergency, accepts_planned_work:input.planned,last_confirmed_at:new Date(now).toISOString()};
}
