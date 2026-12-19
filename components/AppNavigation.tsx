'use client';
import {ArrowUp,History,Home} from 'lucide-react';
import Link from 'next/link';
import {useEffect,useState,useRef} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {appNavigationFallback,isSafeAppHistoryEntry} from '@/services/appNavigation.mjs';
import styles from './AppNavigation.module.css';

type BrowserNavigation={currentEntry?:{index:number};entries:()=>Array<{index:number;url:string|null}>};
export function AppNavigation(){
 const pathname=usePathname(),router=useRouter();
 const [location,setLocation]=useState({path:pathname,search:''});
 const dirty=useRef(new Set<HTMLFormElement>());
 const focusedForm=useRef<HTMLFormElement|null>(null);
 useEffect(()=>{
  const sync=()=>setLocation({path:window.location.pathname,search:window.location.search});
  sync();window.addEventListener('popstate',sync);
  const timer=window.setInterval(()=>{setLocation(old=>old.path===window.location.pathname&&old.search===window.location.search?old:{path:window.location.pathname,search:window.location.search});},500);
  const focus=(e:FocusEvent)=>{const el=e.target as HTMLElement;if(el.closest('[data-scp-app-navigation]'))return;focusedForm.current=el.closest('form[data-property-scroll-target]');};
  document.addEventListener('focusin',focus);
  const changed=(e:Event)=>{const f=(e.target as HTMLElement)?.closest('form');if(f)dirty.current.add(f);};
  const unload=(e:BeforeUnloadEvent)=>{if([...dirty.current].some(f=>f.isConnected)){e.preventDefault();e.returnValue='';}};
  document.addEventListener('input',changed);document.addEventListener('change',changed);window.addEventListener('beforeunload',unload);
  return()=>{window.clearInterval(timer);window.removeEventListener('popstate',sync);document.removeEventListener('focusin',focus);document.removeEventListener('input',changed);document.removeEventListener('change',changed);window.removeEventListener('beforeunload',unload);};
 },[pathname]);
 function allowLeave(){return ![...dirty.current].some(f=>f.isConnected)||window.confirm('This form may contain unsaved changes. Leave this screen?');}
 const parent=appNavigationFallback(location.path,location.search);
 const labels:Record<string,string>={rent:'Rental ledger',utilities:'Utilities',overview:'Overview',property:'Property Management',workspace:'Contractor workspace',business:'Business Suite', 'property-management':'Property Management',maintenance:'Maintenance',settings:'Settings',reports:'Reports'};
 function label(href:string){const u=new URL(href,'https://scp.invalid');const key=u.searchParams.get('tab')||u.pathname.split('/').filter(Boolean).pop()||'';return labels[key]||(!key?'Home':/^[0-9a-f-]{36}$/i.test(key)?'Record':key.replaceAll('-',' '));}
 const crumbs:string[]=[];let next=parent;for(let i=0;i<5;i++){if(crumbs.includes(next))break;crumbs.unshift(next);if(next==='/')break;const u=new URL(next,'https://scp.invalid');next=appNavigationFallback(u.pathname,u.search);}

 function goBack(){
  if(!allowLeave())return;
  const active=focusedForm.current?.isConnected?focusedForm.current:null;
  if(active&&active.id.startsWith('pm-form-')){const target=document.querySelector<HTMLElement>('[id^="pm-records-"]');if(target){focusedForm.current=null;target.focus({preventScroll:true});target.scrollIntoView({block:'start',behavior:'smooth'});return;}}
  router.push(appNavigationFallback(window.location.pathname,window.location.search));
 }
 function goPrevious(){
  if(!allowLeave())return;
  const nav=(window as Window&{navigation?:BrowserNavigation}).navigation;
  if(nav?.currentEntry&&typeof nav.entries==='function'){
   const previous=nav.entries().find(entry=>entry.index===nav.currentEntry!.index-1);
   if(previous&&isSafeAppHistoryEntry(previous.url,window.location.origin)){window.history.back();return;}
  }else if(window.history.length>1&&(window.history.state?.scpWorkspaceBack===true||isSafeAppHistoryEntry(document.referrer||null,window.location.origin))){
   window.history.back();return;
  }
  router.push(appNavigationFallback(window.location.pathname,window.location.search));
 }
 if(pathname==='/')return null;
 return <nav className={styles.dock} aria-label="App navigation" data-scp-app-navigation>
   <div className={styles.crumbs} aria-label="Location">{crumbs.map(href=><Link key={href} href={href} onClick={e=>{if(!allowLeave())e.preventDefault();}}>{label(href)}</Link>)}<span aria-current="page">{label(location.path+location.search)}</span></div>
   <button type="button" onClick={goPrevious} aria-label="Previous visited screen" title="Previous visited screen" style={{background:"transparent",color:"inherit"}}><History aria-hidden="true" size={18}/><span>Previous</span></button>
   <button type="button" onClick={goBack} aria-label="Go to parent page" title="Go to parent page"><ArrowUp aria-hidden="true" size={19}/><span>Back</span></button>
   <Link href="/" onClick={e=>{if(!allowLeave())e.preventDefault();}} aria-label="SCP Home" title="SCP Home"><Home aria-hidden="true" size={18}/><span>Home</span></Link>
 </nav>;
}
