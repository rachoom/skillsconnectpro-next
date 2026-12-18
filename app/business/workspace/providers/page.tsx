import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {ControlledProviderDirectory} from '@/components/ControlledProviderDirectory';
import {businessProviderDirectoryHref} from '@/services/businessProviderBooking.mjs';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'SCP Contractor Directory | Skills Connect Pro',robots:{index:false,follow:false}};
const uuid=/^[0-9a-f-]{36}$/i;
export default async function BusinessProviderDirectory({searchParams}:{searchParams:Promise<{org?:string;request?:string}>}){
 const {org,request}=await searchParams;if(!org||!uuid.test(org))notFound();
 const requestId=request&&uuid.test(request)?request:undefined;
 const {supabase,user}=await getAuthenticatedAccount();
 if(!user)redirect('/sign-in?next='+encodeURIComponent(businessProviderDirectoryHref(org,requestId)));
 const member=await supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle();
 if(!member.data||!['owner','manager','coordinator'].includes(member.data.role))notFound();
 return <ControlledProviderDirectory businessContext={{org,requestId}}/>;
}
