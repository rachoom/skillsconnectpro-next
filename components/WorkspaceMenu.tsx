'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {ArrowUpRight,BriefcaseBusiness,Building2,ChevronRight,FileText,FolderKanban,Home,LayoutDashboard,Menu,Package,Settings,Sparkles,Users,Wallet,Wrench,X} from 'lucide-react';
import styles from './WorkspaceMenu.module.css';
import Image from 'next/image';

export type WorkspaceMenuItem={id:string;label:string;href?:string;description?:string;onSelect?:()=>void;visualIcon?:string};
type Props={title:string;items:WorkspaceMenuItem[];activeId?:string;currentLabel?:string;contentId?:string;workspaces?:WorkspaceMenuItem[];visualIcons?:boolean;autoOpenMobile?:boolean};
function iconFor(item:WorkspaceMenuItem){const text=(item.id+' '+item.label).toLowerCase();return /assistant|\bai\b/.test(text)?Sparkles:/setting|contact/.test(text)?Settings:/tenant|team|provider|contractor/.test(text)?Users:/rent|payment|expense|billing|plan|quotation|quote/.test(text)?Wallet:/propert|site|unit|occupan|lease/.test(text)?Building2:/maintenance|availability|job|opportun|reply/.test(text)?Wrench:/document|report|notice|statement/.test(text)?FileText:/material|procure/.test(text)?Package:/project/.test(text)?FolderKanban:/home/.test(text)?Home:/business/.test(text)?BriefcaseBusiness:LayoutDashboard;}


/** Optional Business Suite artwork. Keep the standard icon if an asset is absent. */
const visualIconById: Record<string,string> = {
 overview:'performance', assistant:'assistant', sites:'properties', property:'properties',
 units:'units', tenants:'tenants', leases:'documents', rent:'rent', utilities:'utilities',
 expenses:'expenses', maintenance:'maintenance', requests:'maintenance', contractors:'contractors',
 quotes:'quotations', reports:'reports', documents:'documents', settings:'settings',people:'team',projects:'workspace',home:'workspace',
 team:'team', business:'workspace', records:'properties', inspections:'inspections',
 scheduling:'scheduling', schedule:'scheduling', partners:'partners',
};
function VisualMenuIcon({asset,item}:{asset:string;item:WorkspaceMenuItem}){
 const [failed,setFailed]=useState(false);
 const Icon=iconFor(item);
 return failed?<span className={styles.icon}><Icon size={21} strokeWidth={1.5}/></span>:
  <span className={styles.visualIcon}><Image src={`/images/business/icons/${asset}.webp`} alt="" aria-hidden="true" width={240} height={192} unoptimized onError={()=>setFailed(true)}/></span>;
}

/** The same navigation is used for local tabs and real routes; it never performs a data mutation. */
export function WorkspaceMenu({title,items,activeId,currentLabel,contentId,workspaces=[],visualIcons=false,autoOpenMobile=false}:Props){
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
 function select(item:WorkspaceMenuItem){close();item.onSelect?.();if(item.onSelect)requestAnimationFrame(()=>{document.querySelector<HTMLElement>('[data-workspace-content]')?.focus({preventScroll:true});(contentId?document.getElementById(contentId):bar.current)?.scrollIntoView({block:'start',behavior:'instant'});});}
 function renderItem(item:WorkspaceMenuItem,external=false){const Icon=iconFor(item);const iconAsset=item.visualIcon??visualIconById[item.id];const contents=<>{visualIcons && iconAsset?<VisualMenuIcon key={iconAsset} asset={iconAsset} item={item}/>:<span className={styles.icon}><Icon size={21} strokeWidth={1.5}/></span>}<span className={styles.copy}><strong>{item.label}</strong>{item.description&&<small>{item.description}</small>}</span>{external?<ArrowUpRight size={17}/>:<ChevronRight size={18}/>}</>;return item.href?<a key={item.id} className={styles.item} href={item.href} aria-current={activeId===item.id?'page':undefined} onClick={()=>select(item)}>{contents}</a>:<button key={item.id} type="button" className={styles.item} aria-current={activeId===item.id?'page':undefined} onClick={()=>select(item)}>{contents}</button>;}
 return <div className={styles.bar} ref={bar} data-workspace-menu><div className={styles.location}><span>{title}</span><strong>{currentLabel||items.find(i=>i.id===activeId)?.label||'Workspace overview'}</strong></div><button type="button" className={styles.trigger} onClick={open} aria-haspopup="dialog"><Menu size={21}/><span>Menu</span></button>
  <dialog className={styles.dialog} ref={dialog} aria-labelledby={headingId} onCancel={releaseScroll} onClose={releaseScroll} onClick={event=>{if(event.target===event.currentTarget){const r=event.currentTarget.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}}}>
   <div className={styles.dialogHeader}><div><span className={styles.eyebrow}>Skills Connect Pro</span><h2 id={headingId}>{title}</h2></div><button type="button" autoFocus className={styles.close} onClick={close} aria-label="Close workspace menu"><X size={23}/></button></div>
   <div className={styles.scroll}><p className={styles.groupTitle}>Your workspace</p><nav aria-label={`${title} functions`} className={styles.items}>{items.map(item=>renderItem(item))}</nav>{workspaces.length>0&&<><p className={styles.groupTitle}>Go to another workspace</p><nav className={styles.items} aria-label="Other workspaces">{workspaces.map(item=>renderItem(item,true))}</nav></>}<div className={styles.footer}>Local people. Real skills. Brighter opportunities.</div></div>
  </dialog>
 </div>;
}
