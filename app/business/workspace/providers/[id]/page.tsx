import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import Link from 'next/link';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {normaliseBusinessProviderId,businessProviderBookingHref,businessProviderDirectoryHref,providerName} from '@/services/businessProviderBooking.mjs';
import {BusinessWorkspaceHeader} from '../../business-header';
import {WorkspaceAutoScroll} from '@/components/WorkspaceAutoScroll';
import {ProviderBookingForm} from './provider-booking-form';
import styles from '../../workspace.module.css';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Request provider availability | Skills Connect Pro',robots:{index:false,follow:false}};
export default async function ProviderBookingPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{org?:string;request?:string}>}){
 const {id}=await params,{org,request}=await searchParams,providerId=normaliseBusinessProviderId(id);
 if(!org||!/^[0-9a-f-]{36}$/i.test(org)||!providerId)notFound();
 const requestId=request&&/^[0-9a-f-]{36}$/i.test(request)?request:undefined;
 const {supabase,user}=await getAuthenticatedAccount();
 if(!user)redirect('/sign-in?next='+encodeURIComponent(businessProviderBookingHref(org,providerId,requestId)));
 const member=await supabase.from('business_memberships').select('role').eq('organisation_id',org).eq('user_id',user.id).maybeSingle();
 if(!member.data||!['owner','manager','coordinator'].includes(member.data.role))notFound();
 const [provider,requests,sites]=await Promise.all([
  getSupabaseAdmin().from('artisans').select('id,name,first_name,last_name,category,location').eq('id',providerId).eq('status','active').eq('approval_status','approved').maybeSingle(),
  supabase.from('business_requests').select('id,title,category,site_id,status').eq('organisation_id',org).not('status','in','(closed,cancelled,completed)').order('created_at',{ascending:false}),
  supabase.from('business_sites').select('id,name').eq('organisation_id',org)
 ]);
 if(!provider.data)notFound();
 const name=providerName(provider.data),jobs=(requests.data||[]).map(r=>({id:r.id,label:r.title+' · '+(sites.data?.find(s=>s.id===r.site_id)?.name||'Site')}));
 return <main className={styles.page} data-workspace-shell data-workspace-content tabIndex={-1}><BusinessWorkspaceHeader org={org} propertyAccess={['owner','manager'].includes(member.data.role)} backHref={businessProviderDirectoryHref(org,requestId)} showFunctions={false}/><div className={styles.shell}>
  <div className={styles.intro+' '+styles.identity}><div><span className={styles.eyebrow}>SCP Contractor Network</span><h1>{name}</h1><p>{provider.data.category||'Service provider'}{provider.data.location?' · '+provider.data.location:''}</p></div></div>
  <Link className={styles.button} href={businessProviderDirectoryHref(org,requestId)}>← Choose another provider</Link>
  {requests.error||sites.error?<div className={styles.alert}>Business records could not be loaded. Please try again.</div>:<><WorkspaceAutoScroll target="provider-booking-form"/><ProviderBookingForm org={org} providerId={providerId} name={name} jobs={jobs} requestId={requestId}/></>}
 </div></main>;
}
