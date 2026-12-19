'use client';
import {ArrowUp,History,Home} from 'lucide-react';
import Link from 'next/link';
import {usePathname,useRouter} from 'next/navigation';
import {appNavigationFallback,isSafeAppHistoryEntry} from '@/services/appNavigation.mjs';
import styles from './AppNavigation.module.css';

type BrowserNavigation={currentEntry?:{index:number};entries:()=>Array<{index:number;url:string|null}>};
export function AppNavigation(){
 const pathname=usePathname(),router=useRouter();
 function goBack(){
  router.push(appNavigationFallback(window.location.pathname,window.location.search));
 }
 function goPrevious(){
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
   <button type="button" onClick={goPrevious} aria-label="Previous visited screen" title="Previous visited screen" style={{background:"transparent",color:"inherit"}}><History aria-hidden="true" size={18}/><span>Previous</span></button>
   <button type="button" onClick={goBack} aria-label="Go to parent page" title="Go to parent page"><ArrowUp aria-hidden="true" size={19}/><span>Back</span></button>
   <Link href="/" aria-label="SCP Home" title="SCP Home"><Home aria-hidden="true" size={18}/><span>Home</span></Link>
 </nav>;
}
