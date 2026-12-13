import type { Metadata } from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {supabase} from '@/services/supabase';
import {LOCAL_SERVICES,localService,localPath,assistantPath,intakePath,type LocalService} from '@/services/localServiceCatalog';
import styles from '../../local-services.module.css';
export const dynamic='force-dynamic';
type Props={params:Promise<{trade:string;area:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {trade,area}=await params,s=localService(trade,area);
 if(!s)return {title:'Service not found',robots:{index:false,follow:false}};
 const title=s.label+' in '+s.place+' | Skills Connect Pro';
 const description=s.description+' Find suitable local providers and request assistance in '+s.place+', Ekurhuleni.';
 return {title,description,alternates:{canonical:localPath(s)},openGraph:{title,description,url:localPath(s),type:'website'},twitter:{card:'summary',title,description}};
}
async function providers(s:LocalService){
 try{
 const {data,error,count}=await supabase.from('artisans').select('id,name,first_name,last_name,category,location',{count:'exact'}).eq('status','active').ilike('location','%'+s.place+'%').order('id').limit(1000);
 if(error||count===null||count!==(data?.length??0))return null;
 return (data??[]).filter(p=>new RegExp(s.pattern,'i').test(p.category||'')).filter(p=>typeof p.id==='number'||typeof p.id==='string').map(p=>({id:p.id,name:p.name?.trim()||[p.first_name,p.last_name].filter(Boolean).join(' ')||'Service provider',category:p.category})); 
 }catch{return null;}
}
export default async function LocalPage({params}:Props){
 const {trade,area}=await params,s=localService(trade,area);
 if(!s)notFound();
 const matches=await providers(s);
 const related=LOCAL_SERVICES.filter(p=>p!==s&&(p.area===s.area||p.trade===s.trade)).slice(0,6);
 return <main className={styles.page}><div className={styles.wrap}><nav className={styles.nav} aria-label="Service navigation"><Link href="/">Skills Connect Pro</Link><Link href="/services">All local services</Link></nav><header className={styles.hero}><span className={styles.kicker}>Local people · real skills · Ekurhuleni</span><h1>{s.label} in {s.place}</h1><p>{s.description} Describe your job, compare suitable responses and choose who to connect with.</p><div className={styles.actions}><a href={assistantPath(s)} className={styles.primary}>Tell our assistant what you need →</a><a href={intakePath(s)} className={styles.secondary}>Request a service manually</a></div><p>Start a service request for free. Quotes, availability and final pricing depend on the provider and job. Continuing stores a short-lived campaign cookie. See our privacy policy.</p></header>
 <section className={styles.section}><h2>Explore providers serving {s.place}</h2>{matches===null?<p>Provider listings are temporarily unavailable. You can still <a href={intakePath(s)}>submit a request</a>.</p>:matches.length===0?<p>No matching approved profiles currently list this area. Submit a request so we can check suitable alternatives.</p>:<><p>{matches.length} approved marketplace profile{matches.length===1?'':'s'} list this trade and area. Availability and qualifications should be confirmed for your specific job.</p><div className={styles.grid}>{matches.slice(0,12).map(p=><Link className={styles.card} href={'/browse-providers?provider='+encodeURIComponent(String(p.id))} key={p.id}><strong>{p.name}</strong><small>{p.category}</small><small>View provider profile →</small></Link>)}</div>{matches.length>12&&<p><Link href="/browse-providers">Explore more provider profiles</Link></p>}</>}</section>
 <section className={styles.section}><h2>Prepare your request</h2><p>{s.guide}</p><h3>What details should I include?</h3><p>{s.question}</p><h3>How do I compare quotations?</h3><p>{s.compare}</p><h3>How does Skills Connect Pro work?</h3><p>Submit your request, receive responses from suitable providers when available, and choose whether to connect. We are a marketplace, not the contractor. A request does not guarantee a quotation or completed job.</p><a href={intakePath(s)}>Start your {s.place} service request →</a></section>
 <section className={styles.section}><h2>Other local services</h2><div className={styles.grid}>{related.map(p=><Link key={localPath(p)} className={styles.card} href={localPath(p)}><strong>{p.label} in {p.place}</strong><small>{p.description}</small></Link>)}</div><p><Link href="/services">Browse the complete local service guide</Link></p></section><footer className={styles.footer}>Skills Connect Pro · Ekurhuleni marketplace · Provider availability varies. <Link href="/privacy-policy">Privacy policy</Link> · <a href="/api/acquisition/enter?source=none">Request without campaign tracking</a> · <Link href="/">Home</Link></footer></div></main>;
}
