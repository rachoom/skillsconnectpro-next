import {WorkspaceMenu} from '@/components/WorkspaceMenu';
import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { isProviderAdminRequest } from '@/services/providerAdminSession';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';

export const dynamic = 'force-dynamic';
export default async function AdminBusinessRequest({ params }: { params: Promise<{ id:string }> }) {
  const {id}=await params;
  const h=await headers();
  if(!isProviderAdminRequest(new Request('https://www.skillsconnectpro.co.za',{headers:h}))) redirect('/admin-dashboard');
  const db=getSupabaseAdmin();
  const {data:r}=await db.from('business_requests').select('*').eq('id',id).maybeSingle();
  if(!r)notFound();
  const [site,org,activity,quotes]=await Promise.all([
    db.from('business_sites').select('name,address').eq('id',r.site_id).maybeSingle(),
    db.from('business_organisations').select('name').eq('id',r.organisation_id).maybeSingle(),
    db.from('business_activity').select('detail,created_at').eq('request_id',id).order('created_at',{ascending:false}),
    db.from('business_quotes').select('contractor_name,amount,status,created_at').eq('request_id',id),
  ]);
  return <main data-workspace-shell data-workspace-admin data-workspace-content tabIndex={-1} className="min-h-screen bg-zinc-950 px-4 py-8 text-white"><div className="mx-auto max-w-3xl"><WorkspaceMenu title="Commercial request" items={[{id:"brief",label:"Request brief",href:"#admin-request-brief"},{id:"quotes",label:"Quotations",href:"#admin-request-quotes"},{id:"history",label:"Activity history",href:"#admin-request-history"}]} workspaces={[{id:"commercial",label:"Commercial Command Centre",href:"/business/admin"},{id:"command",label:"Command Centre",href:"/admin-dashboard"}]}/><Link href="/business/admin" className="text-amber-300">← Commercial Command Centre</Link><p className="mt-8 text-xs uppercase tracking-widest text-amber-300">{org.data?.name} · {site.data?.name}</p><h1 className="mt-3 text-3xl font-bold">{r.title}</h1><p className="mt-3 text-zinc-300">{r.status.replaceAll('_',' ')} · {r.priority} · {r.coordination.replaceAll('_',' ')}</p><section id="admin-request-brief" className="mt-6 rounded-2xl border border-white/15 bg-zinc-900 p-5"><h2 className="font-bold">Request</h2><p className="mt-3 whitespace-pre-wrap">{r.description}</p><p className="mt-3 text-sm text-zinc-300">{site.data?.address}</p></section><section id="admin-request-quotes" className="mt-4 rounded-2xl border border-white/15 bg-zinc-900 p-5"><h2 className="font-bold">Quotations</h2>{quotes.data?.map(q=><p key={q.created_at} className="mt-3">{q.contractor_name} · R{q.amount} · {q.status}</p>)}</section><section id="admin-request-history" className="mt-4 rounded-2xl border border-white/15 bg-zinc-900 p-5"><h2 className="font-bold">Activity history</h2>{activity.data?.map(e=><p key={e.created_at} className="mt-3 text-sm">{new Date(e.created_at).toLocaleString('en-ZA')} · {e.detail}</p>)}</section><p className="mt-6 text-sm text-zinc-300">Coordinate assisted and managed work with the customer; financial approval remains with their authorised business users.</p></div></main>;
}
