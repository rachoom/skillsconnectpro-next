import { NextResponse } from 'next/server';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
import { getRespondingProviderId } from '@/services/marketplace/providerResponses';
import { availabilityUpdate, effectiveAvailability } from '@/services/marketplace/providerAvailabilityPolicy.js';
import { enforcePublicRequestLimit, readBoundedJson, publicRequestError } from '@/services/publicRequestGuard';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
function json(body:unknown, status=200) { return NextResponse.json(body,{status,headers}); }
async function access(request:Request) {
  const token=request.headers.get('x-scp-opportunity-token');
  let providerId:number|null=null;
  let account=false;
  if (token) {
    providerId=await getRespondingProviderId(token);
  } else {
    const {supabase,user}=await getAuthenticatedAccount();
    if (!user) return null;
    const {data,error}=await supabase.from('account_roles').select('linked_artisan_id').eq('user_id',user.id).eq('role','artisan').eq('status','active').not('linked_artisan_id','is',null).limit(1).maybeSingle();
    if (error) throw new Error('Unable to verify provider access.');
    providerId=Number(data?.linked_artisan_id);
    account=true;
  }
  if (!providerId || !Number.isInteger(providerId) || providerId<=0) return null;
  const admin=getSupabaseAdmin();
  const {data,error}=await admin.from('artisans').select('id').eq('id',providerId).eq('status','active').eq('approval_status','approved').maybeSingle();
  if (error) throw new Error('Unable to verify provider profile.');
  return data ? {admin,providerId,account} : null;
}
const fields='availability_status,available_until,accepts_emergency_jobs,accepts_planned_work';
function snapshot(row:{availability_status:string;available_until:string|null;accepts_emergency_jobs:boolean;accepts_planned_work:boolean}|null) {
  return {status:effectiveAvailability(row),until:row?.available_until ?? null,emergency:row?.accepts_emergency_jobs ?? false,planned:row?.accepts_planned_work ?? true};
}
export async function GET(request:Request) {
  try {
    const auth=await access(request);
    if(!auth) return json({error:'Sign in as a provider or reply through a valid opportunity link to manage availability.'},403);
    const {data,error}=await auth.admin.from('provider_availability').select(fields).eq('provider_id',auth.providerId).maybeSingle();
    if(error) throw error;
    return json({availability:snapshot(data)});
  } catch(error) { console.error('Availability lookup failed',error); return json({error:'Availability is temporarily unavailable. Your current jobs are unchanged.'},503); }
}
export async function POST(request:Request) {
  try {
    const blocked=await enforcePublicRequestLimit(request,'provider_availability',30);
    if(blocked) return blocked;
    const auth=await access(request);
    if(!auth) return json({error:'Sign in as a provider or reply through a valid opportunity link to manage availability.'},403);
    const input=await readBoundedJson(request,3000);
    let update;
    try { update=availabilityUpdate(input,auth.account); } catch(error) {return json({error:error instanceof Error?error.message:'Choose a valid availability.'},400);}
    const {data,error}=await auth.admin.from('provider_availability').upsert({provider_id:auth.providerId,...update},{onConflict:'provider_id'}).select(fields).single();
    if(error) throw error;
    return json({availability:snapshot(data)});
  } catch(error) { const invalid=publicRequestError(error); if(invalid)return invalid; console.error('Availability update failed',error); return json({error:'Could not save availability. Please retry. Your existing jobs are unchanged.'},503); }
}
