'use client';

import {useEffect,useId,useRef} from 'react';
import {Menu,X} from 'lucide-react';
import styles from './WorkspaceMenu.module.css';
import {ModuleTiles,type ModuleTileItem} from './ModuleTiles';

export type WorkspaceMenuItem=ModuleTileItem;
type Props={title:string;items:WorkspaceMenuItem[];activeId?:string;currentLabel?:string;contentId?:string;workspaces?:WorkspaceMenuItem[];visualIcons?:boolean;autoOpenMobile?:boolean;showLauncher?:boolean;scrollOnSelect?:boolean;launcherId?:string;triggerId?:string};
/** The same navigation is used for local tabs and real routes; it never performs a data mutation. */
export function WorkspaceMenu({title,items,activeId,currentLabel,contentId,workspaces=[],visualIcons=true,autoOpenMobile=false,showLauncher=false,scrollOnSelect=true,launcherId,triggerId}:Props){
 const dialog=useRef<HTMLDialogElement>(null),bar=useRef<HTMLDivElement>(null),headingId=useId();
 const oldOverflow=useRef<string|null>(null);
 function releaseScroll(){if(oldOverflow.current!==null){document.body.style.overflow=oldOverflow.current;oldOverflow.current=null;}}
 function close(){dialog.current?.close();releaseScroll();}
 function open(){if(!dialog.current||dialog.current.open)return;oldOverflow.current=document.body.style.overflow;document.body.style.overflow='hidden';dialog.current.showModal();}
 useEffect(()=>()=>releaseScroll(),[]);
 useEffect(()=>{
  if(!autoOpenMobile||!window.matchMedia('(max-width: 1024px), (pointer: coarse) and (max-width: 1366px)').matches)return;
  const node=dialog.current;if(!node||node.open)return;
  oldOverflow.current=document.body.style.overflow;document.body.style.overflow='hidden';node.showModal();
  return ()=>{if(node.open)node.close();if(oldOverflow.current!==null){document.body.style.overflow=oldOverflow.current;oldOverflow.current=null;}};
 },[autoOpenMobile]);
 function select(item:WorkspaceMenuItem){close();item.onSelect?.();if(item.onSelect&&scrollOnSelect)requestAnimationFrame(()=>{document.querySelector<HTMLElement>('[data-workspace-content]')?.focus({preventScroll:true});(contentId?document.getElementById(contentId):bar.current)?.scrollIntoView({block:'start',behavior:'instant'});});}
 return <><div className={styles.bar} ref={bar} data-workspace-menu><div className={styles.location}><span>{title}</span><strong>{currentLabel||items.find(i=>i.id===activeId)?.label||'Workspace overview'}</strong></div><button id={triggerId} type="button" className={styles.trigger} onClick={open} aria-haspopup="dialog"><Menu size={21}/><span>Menu</span></button>
  <dialog className={styles.dialog} ref={dialog} aria-labelledby={headingId} onCancel={releaseScroll} onClose={releaseScroll} onClick={event=>{if(event.target===event.currentTarget){const r=event.currentTarget.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}}}>
   <div className={styles.dialogHeader}><div><span className={styles.eyebrow}>Skills Connect Pro</span><h2 id={headingId}>{title}</h2></div><button type="button" autoFocus className={styles.close} onClick={close} aria-label="Close workspace menu"><X size={23}/></button></div>
   <div className={styles.scroll}><p className={styles.groupTitle}>Your workspace</p><ModuleTiles label={`${title} functions`} items={items} activeId={activeId} compact visualIcons={visualIcons} onChoose={select}/>{workspaces.length>0&&<><p className={styles.groupTitle}>Go to another workspace</p><ModuleTiles label="Other workspaces" items={workspaces} compact visualIcons={visualIcons} onChoose={select}/></>}<div className={styles.footer}>Local people. Real skills. Brighter opportunities.</div></div>
  </dialog>
 </div>{showLauncher&&(!activeId||activeId==='overview')&&<div id={launcherId} tabIndex={launcherId?-1:undefined} className={styles.launcher}><ModuleTiles label={`${title} quick navigation`} items={items.filter(i=>i.id!=='overview')} visualIcons={visualIcons} onChoose={select}/></div>}</>;
}
