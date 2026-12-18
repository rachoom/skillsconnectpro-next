import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getAuthenticatedAccount } from '@/services/supabase/server';
import { businessFilter,businessWorkspaceHref } from '@/services/businessNavigation.mjs';
import { BusinessWorkspace } from './workspace';
import type { BusinessBooking, BusinessContractor, BusinessDocument, BusinessMember, BusinessOrg, BusinessQuote, BusinessRequest, BusinessSite } from './types';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Commercial Command Centre | Skills Connect Pro' };
type Props = { searchParams: Promise<{ org?: string; tab?: string; site?: string; focus?:string; filter?:string }> };

export default async function BusinessWorkspacePage({ searchParams }: Props) {
  const params = await searchParams;
  const { supabase, user } = await getAuthenticatedAccount();
  if (!user) redirect('/sign-in?next='+encodeURIComponent(businessWorkspaceHref(params)));
  const membershipResult = await supabase.from('business_memberships').select('organisation_id,user_id,role').eq('user_id', user.id);
  if (membershipResult.error) return <main style={{ padding: 32, minHeight: '100vh' }}><h1>Business workspace unavailable</h1><p>The commercial workspace is being set up. Please try again shortly.</p></main>;
  const memberships = (membershipResult.data ?? []) as BusinessMember[];
  const selected = memberships.find(m => m.organisation_id === params.org) ?? memberships[0];
  if (!selected) return <BusinessWorkspace userId={user.id} memberships={[]} organisations={[]} sites={[]} contractors={[]} documents={[]} requests={[]} quotes={[]} bookings={[]} initialTab={params.tab||"overview"} initialFocus={params.focus} initialFilter={businessFilter(params.tab,params.filter)} />;
  const ids = memberships.map(m => m.organisation_id);
  const [orgResult, siteResult, contractorResult, documentResult, requestResult, quoteResult, bookingResult] = await Promise.all([
    supabase.from('business_organisations').select('id,name,industry,onboarding_status').in('id', ids),
    supabase.from('business_sites').select('id,organisation_id,name,address,property_type,reference,manager_name').eq('organisation_id', selected.organisation_id).order('name'),
    supabase.from('business_contractors').select('id,organisation_id,display_name,trade,contact_email,contact_phone,private_notes').eq('organisation_id', selected.organisation_id).order('display_name'),
    supabase.from('business_contractor_documents').select('id,contractor_id,document_type,status,expires_on').eq('organisation_id', selected.organisation_id).order('created_at', { ascending: false }),
    supabase.from('business_requests').select('id,organisation_id,site_id,title,description,category,priority,coordination,status,assigned_contractor_id,preferred_marketplace_provider_id,preferred_marketplace_provider_name,estimated_cost,approved_cost,invoice_cost,recorded_payment,due_at,created_at,updated_at').eq('organisation_id', selected.organisation_id).order('created_at', { ascending: false }),
    supabase.from('business_quotes').select('id,request_id,contractor_name,amount,currency,status,created_at,decided_at').eq('organisation_id', selected.organisation_id).order('created_at', { ascending: false }),
    supabase.from('business_bookings').select('id,organisation_id,request_id,contractor_id,marketplace_provider_id,marketplace_provider_name,starts_at,ends_at,status,delivery_status,created_at').eq('organisation_id', selected.organisation_id).order('starts_at',{ascending:true}),
  ]);
  const problem = [orgResult, siteResult, contractorResult, documentResult, requestResult, quoteResult, bookingResult].find(r => r.error)?.error;
  if (problem) return <main style={{ padding: 32, minHeight: '100vh' }}><h1>Unable to load this workspace</h1><p>Please try again shortly. Your records have not changed.</p></main>;
  return <BusinessWorkspace key={selected.organisation_id+':'+(params.tab||'overview')+':'+(params.site||'')+':'+(params.focus||'')+':'+(params.filter||'')} userId={user.id} memberships={memberships} organisations={(orgResult.data ?? []) as BusinessOrg[]} sites={(siteResult.data ?? []) as BusinessSite[]} contractors={(contractorResult.data ?? []) as BusinessContractor[]} documents={(documentResult.data ?? []) as BusinessDocument[]} requests={(requestResult.data ?? []) as BusinessRequest[]} quotes={(quoteResult.data ?? []) as BusinessQuote[]} bookings={(bookingResult.data ?? []) as BusinessBooking[]} initialTab={params.tab || 'overview'} initialOrgId={selected.organisation_id} initialSiteId={params.site} initialFocus={params.focus} initialFilter={businessFilter(params.tab,params.filter)} />;
}
