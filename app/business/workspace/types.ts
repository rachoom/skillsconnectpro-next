export type BusinessOrg = { id: string; name: string; industry: string; onboarding_status: string };
export type BusinessMember = { organisation_id: string; user_id: string; role: string };
export type BusinessSite = { id: string; organisation_id: string; name: string; address: string; property_type: string; reference: string; manager_name: string };
export type BusinessContractor = { id: string; organisation_id: string; display_name: string; trade: string; contact_email: string; contact_phone: string; private_notes: string };
export type BusinessDocument = { id: string; contractor_id: string; document_type: string; status: string; expires_on: string | null };
export type BusinessRequest = { id: string; organisation_id: string; site_id: string; title: string; description: string; category: string; priority: string; coordination: string; status: string; assigned_contractor_id?: string | null; preferred_marketplace_provider_id?: number | null; preferred_marketplace_provider_name?: string | null; estimated_cost: number | null; approved_cost: number | null; invoice_cost: number | null; recorded_payment: number | null; due_at: string | null; created_at: string; updated_at: string };
export type BusinessQuote = { id: string; request_id: string; contractor_name: string; amount: number; currency: string; status: string; created_at: string; decided_at: string | null };
export type BusinessEvent = { id: number; request_id: string; event_type: string; detail: string; created_at: string };

export type BusinessBooking = {id:string;organisation_id:string;request_id:string;contractor_id:string|null;marketplace_provider_id:number|null;marketplace_provider_name:string|null;starts_at:string;ends_at:string;status:'diary'|'pending'|'confirmed'|'declined'|'proposed'|'cancelled';delivery_status:string;created_at:string};
