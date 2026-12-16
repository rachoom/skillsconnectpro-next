import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {loadPropertyWorkspace} from '@/services/propertyWorkspace';
import {PropertyPortal} from './property-portal';
import {ActivateProperty} from './activate';
export const dynamic='force-dynamic';export const metadata={title:'SCP Property Management | Skills Connect Pro'};
export default async function PropertyPage({searchParams}:{searchParams:Promise<{org?:string;tab?:string;filter?:string}>}){const p=await searchParams;const {supabase,user}=await getAuthenticatedAccount();if(!user)redirect('/sign-in?next=%2Fbusiness%2Fproperty');const m=await supabase.from('business_memberships').select('organisation_id,role').eq('user_id',user.id);const org=m.data?.find(x=>x.organisation_id===p.org)??m.data?.[0];if(!org)return <main className="min-h-screen bg-zinc-950 p-8 text-white"><h1>SCP Property Management</h1><Link href="/business/workspace">Create your business workspace →</Link></main>;const result=await loadPropertyWorkspace(org.organisation_id);if(!result.data)return <ActivateProperty org={org.organisation_id} owner={org.role==='owner'} error={result.error||'Workspace unavailable.'}/>;return <PropertyPortal data={result.data} initialTab={p.tab||'overview'} initialFilter={p.filter||''}/>;}
