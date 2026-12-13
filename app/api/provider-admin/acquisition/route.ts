import {NextResponse} from 'next/server';
import {requireProviderAdmin} from '@/services/providerAdminSession';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){try{requireProviderAdmin(request);const db=getSupabaseAdmin();const [local,referrals]=await Promise.all([db.rpc('scp_local_acquisition_report'),db.rpc('scp_provider_referral_report')]);if(local.error||referrals.error)throw Error('Acquisition reporting unavailable');return NextResponse.json({local:local.data,referrals:referrals.data},{headers});}catch(e){return NextResponse.json({error:e instanceof Error&&e.name==='UnauthorisedError'?'Unauthorised.':'Acquisition reports temporarily unavailable.'},{status:e instanceof Error&&e.name==='UnauthorisedError'?401:503,headers});}}
