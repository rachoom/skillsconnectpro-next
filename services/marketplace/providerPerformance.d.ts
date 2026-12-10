type Invitation = { id: string; status: string; created_at: string; delivered_at?: string | null; viewed_at?: string | null; sent_at?: string | null; response_deadline?: string | null };
type Response = { lead_invitation_id: string; created_at: string };
type Match = { project_id: string; status: string; selected_at?: string | null; completion_reported_at?: string | null };
export function providerPerformance(invites: Invitation[], responses: Response[], matches: Match[], options: { since: string; now?: number }): { received: number; answered: number; overdue: number; pending: number; observed: number; responseRate: number | null; averageMinutes: number | null; timeSamples: number; selected: number; completed: number };
export function formatResponseTime(minutes: number | null): string;
