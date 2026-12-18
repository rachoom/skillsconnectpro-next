import type {Metadata} from 'next';
import {createHash} from 'node:crypto';
import {notFound} from 'next/navigation';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {BookingReply} from './reply';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Contractor Booking | Skills Connect Pro',robots:{index:false,follow:false}};
export default async function BookingPage({params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))notFound();
 const db=getSupabaseAdmin();
 const hash=createHash('sha256').update(token).digest('hex');
 const {data:b}=await db.from('business_bookings').select('id,organisation_id,request_id,contractor_id,marketplace_provider_id,marketplace_provider_name,status,starts_at,ends_at,notes,token_expires_at').eq('response_token_hash',hash).maybeSingle();
 if(!b||b.status!=='pending'||!b.token_expires_at||Date.parse(b.token_expires_at)<Date.now())return <main style={{background:'#050505',minHeight:'100vh',color:'#f7eac5',padding:'min(10vw,55px)'}}><h1>Booking link unavailable</h1><p>It may have been answered, cancelled or expired. Contact the property manager for a new request.</p></main>;
 const [r,c,o]=await Promise.all([
  db.from('business_requests').select('title').eq('id',b.request_id).eq('organisation_id',b.organisation_id).maybeSingle(),
  b.marketplace_provider_id?Promise.resolve({data:{display_name:b.marketplace_provider_name||'SCP provider'}}):db.from('business_contractors').select('display_name').eq('id',b.contractor_id).eq('organisation_id',b.organisation_id).maybeSingle(),
  db.from('business_organisations').select('name').eq('id',b.organisation_id).maybeSingle()
 ]);
 if(!r.data||!c.data||!o.data)notFound();
 return <BookingReply token={token} company={o.data.name} contractor={c.data.display_name} title={r.data.title} start={b.starts_at} end={b.ends_at} notes={b.notes}/>;
}
