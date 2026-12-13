import { NextResponse } from 'next/server';
import { requireProviderAdmin } from '@/services/providerAdminSession';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = {'Cache-Control':'private, no-store'};
export async function GET(request: Request) {
  try {
    requireProviderAdmin(request);
    const db=getSupabaseAdmin();
    const now=Date.now();
    const today=new Date(now+7200000).toISOString().slice(0,10);
    const midnight=Date.parse(today+'T00:00:00Z')-7200000;
    const since=new Date(midnight-6*86400000).toISOString();
    const end=new Date(now).toISOString();
    const count=(table:string)=>db.from(table).select('id',{count:'exact',head:true});
    const all=await Promise.all([
      count('artisans'),
      count('artisans').eq('status','active').eq('approval_status','approved'),
      count('artisans').eq('status','active').eq('approval_status','approved').eq('is_claimed',true),
      count('projects').eq('status','completed'),
      count('projects').gte('created_at',since).lte('created_at',end),
      count('lead_invitations').gte('created_at',since).lte('created_at',end),
      count('lead_invitations').gte('delivered_at',since).lte('delivered_at',end),
      count('provider_responses').gte('created_at',since).lte('created_at',end),
      count('project_matches').gte('selected_at',since).lte('selected_at',end),
      count('lead_invitations').eq('status','failed').gte('created_at',since).lte('created_at',end),
      count('projects').in('status',['matching','responses_received']),
      db.from('admin_project_reviews').select('project_id,projects!inner(id)',{count:'exact',head:true}).eq('classification','genuine').eq('fulfilment_verified',true).eq('projects.status','completed'),
      db.from('admin_project_reviews').select('project_id,projects!inner(id)',{count:'exact',head:true}).in('classification',['genuine','test','demo']).eq('projects.status','completed'),
    ]);
    if(all.some(r=>r.error||typeof r.count!=='number')) throw new Error('One or more exact counts unavailable');
    const [profiles,approved,claimed,recordedCompletions,submitted,invited,delivered,responses,selections,failed,open,verifiedCompletions,classifiedCompletions]=all.map(r=>r.count!);
    return NextResponse.json({checkedAt:end,since,providers:{profiles,approved,claimed,target:700},fulfilment:{recordedCompletions,verifiedCompletions,classifiedCompletions,target:100},activity:{submitted,invited,delivered,responses,selections,failed,open}},{headers});
  } catch(error) {
    if(error instanceof Error && error.name==='UnauthorisedError') return NextResponse.json({error:'Unauthorised.'},{status:401,headers});
    console.error('Command centre count unavailable:',error);
    return NextResponse.json({error:'Marketplace counters temporarily unavailable. Refresh to retry.'},{status:503,headers});
  }
}
