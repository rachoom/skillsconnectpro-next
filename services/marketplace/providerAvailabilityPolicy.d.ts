export type AvailabilityStatus = 'available_now'|'available_today'|'available_later'|'unavailable'|'unknown';
export function effectiveAvailability(row?: {availability_status:string;available_until?:string|null}|null, now?:number): AvailabilityStatus;
export function availabilityUpdate(input:unknown, account:boolean, now?:number): {availability_status:AvailabilityStatus;available_from:string;available_until:string|null;accepts_emergency_jobs:boolean;accepts_planned_work:boolean;last_confirmed_at:string};
