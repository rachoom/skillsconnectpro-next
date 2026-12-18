import {NextResponse} from 'next/server';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {providerName} from '@/services/businessProviderBooking.mjs';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(request:Request){
 const params=new URL(request.url).searchParams,org=params.get('org')||'',source=params.get('source')||'',raw=(params.get('q')||'').trim();
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(org)||!['own','scp'].includes(source)||raw.length>80)return reply({error:'Invalid contractor selection.'},400);
 const {supabase,user}=await getAuthenticatedAccount();
 if(!user)return reply({error:'Sign in required.'},401);
 const member=await supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle();
 if(member.error||!member.data||!['owner','manager','coordinator'].includes(member.data.role))return reply({error:'Contractor selection is not available for this account.'},403);
 try{
  if(source==='own'){
   const data=await supabase.from('business_contractors').select('id,display_name,trade').eq('organisation_id',org).order('display_name').limit(200);
   if(data.error)throw Error('Private contractors unavailable.');
   return reply({contractors:(data.data||[]).map(c=>({id:c.id,name:c.display_name,trade:c.trade}))});
  }
  // Only public identity fields are returned. Strip PostgREST syntax characters from search.
  const words=raw.replace(/[^\p{L}\p{N}\s-]/gu,' ').split(/\s+/).filter(Boolean).slice(0,5);
  let query=getSupabaseAdmin().from('artisans').select('id,name,first_name,last_name,category,location').eq('status','active').eq('approval_status','approved');
  for(const word of words)query=query.or(['name','first_name','last_name','category','location'].map(k=>k+'.ilike.%'+word+'%').join(','));
  const data=await query.order('name',{nullsFirst:false}).order('id').limit(80);
  if(data.error)throw Error('SCP providers unavailable.');
  return reply({contractors:(data.data||[]).map(c=>({id:String(c.id),name:providerName(c),trade:c.category,location:c.location}))});
 }catch{console.error('Maintenance contractor selection unavailable');return reply({error:'Could not load contractors. Try again.'},503);}
}
