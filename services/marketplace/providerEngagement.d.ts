type Profile={id:number;name?:string|null;first_name?:string|null;last_name?:string|null;category?:string|null;location?:string|null;is_claimed?:boolean|null};
type Invite={id:string;provider_id:number;status:string;created_at:string;delivered_at?:string|null;viewed_at?:string|null;sent_at?:string|null;response_deadline?:string|null};
type Reply={provider_id:number;lead_invitation_id:string;created_at:string};
type Availability={provider_id:number;availability_status:string;available_until?:string|null};
export type EngagementRow={id:number;name:string;category:string;location:string;claimed:boolean;availability:string;availableUntil:string|null;lastReply:string|null;invited:number;failed:number;unconfirmed:number;received:number;answered:number;overdue:number;pending:number;observed:number;responseRate:number|null;averageMinutes:number|null;timeSamples:number;selected:number;completed:number;flags:string[]};
export type EngagementCounts={total:number;reached:number;claimed:number;responsive:number;not_reached:number;delivery_issue:number;follow_up:number;awaiting_reply:number;available:number;paused:number;unconfirmed:number};
export function providerEngagement(profiles:Profile[],invites:Invite[],replies:Reply[],availability:Availability[],options:{since:string;now?:number}):{counts:EngagementCounts;rows:EngagementRow[]};
