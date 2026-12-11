type Project={id:string;title:string|null;category:string|null;location_text:string|null;status:string;urgency:string;created_at:string;updated_at:string;response_target_at:string|null};
type Invitation={project_id:string;status:string;delivered_at:string|null;viewed_at:string|null;response_deadline:string|null};
type Reply={project_id:string;response_type:string;valid_until:string|null;arrival_window_end:string|null};
type Match={project_id:string;status:string;selected_at:string|null;contact_released_at:string|null;completion_reported_at:string|null};
export type Intervention={id:string;title:string;category:string;location:string;status:string;urgency:string;ageHours:number;priority:number;reasons:{code:string;priority:number;label:string;action:string}[];invited:number;failed:number;delivered:number;replies:number;actionableReplies:number;pending:number};
export function marketplaceInterventions(p:Project[],i:Invitation[],r:Reply[],m:Match[],now?:number):{scanned:number;queue:Intervention[];counts:{total:number;high:number;medium:number;low:number}};
