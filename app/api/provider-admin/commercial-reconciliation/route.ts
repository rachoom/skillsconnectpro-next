import {NextResponse} from 'next/server';
import {requireProviderAdmin} from '@/services/providerAdminSession';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){
 try{
 requireProviderAdmin(request);
 const {data,error}=await getSupabaseAdmin().rpc('scp_commercial_reconciliation');
 if(error||!data)throw Error('Reconciliation unavailable');
 return NextResponse.json(data,{headers});
 }catch(e){if(e instanceof Error&&e.name==='UnauthorisedError')return NextResponse.json({error:'Unauthorised.'},{status:401,headers});console.error('Reconciliation report failed',e);return NextResponse.json({error:'Reconciliation temporarily unavailable. No financial records have been changed.'},{status:503,headers});}
}
