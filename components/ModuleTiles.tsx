'use client';

import {useState} from 'react';
import Image from 'next/image';
import {ArrowRight,BriefcaseBusiness,Building2,FileText,FolderKanban,Home,LayoutDashboard,Package,Settings,Sparkles,Users,Wallet,Wrench} from 'lucide-react';
import styles from './ModuleTiles.module.css';

export type ModuleTileItem={id:string;label:string;href?:string;description?:string;value?:string|number;onSelect?:()=>void;visualIcon?:string};
function iconFor(item:ModuleTileItem){const text=(item.id+' '+item.label).toLowerCase();return /assistant|\bai\b/.test(text)?Sparkles:/setting|contact/.test(text)?Settings:/tenant|team|provider|contractor/.test(text)?Users:/rent|payment|expense|billing|plan|quotation|quote/.test(text)?Wallet:/propert|site|unit|occupan|lease/.test(text)?Building2:/maintenance|availability|job|opportun|reply/.test(text)?Wrench:/document|report|notice|statement/.test(text)?FileText:/material|procure/.test(text)?Package:/project/.test(text)?FolderKanban:/home/.test(text)?Home:/business/.test(text)?BriefcaseBusiness:LayoutDashboard;}


/** Use approved workspace artwork; fall back to a familiar icon if an asset is absent. */
const visualIconById: Record<string,string> = {
 overview:'performance', assistant:'assistant', sites:'properties', property:'properties',
 units:'units', tenants:'tenants', leases:'documents', rent:'rent', utilities:'utilities',
 expenses:'expenses', maintenance:'maintenance', requests:'maintenance', contractors:'contractors',
 quotes:'quotations', reports:'reports', documents:'documents', settings:'settings',people:'team',projects:'workspace',home:'workspace',
 team:'team', business:'workspace', records:'properties', inspections:'inspections',
 scheduling:'scheduling', partners:'partners',
};
function VisualMenuIcon({asset,item}:{asset:string;item:ModuleTileItem}){
 const [failed,setFailed]=useState(false);
 const Icon=iconFor(item);
 return failed?<span className={styles.icon}><Icon size={21} strokeWidth={1.5} aria-hidden="true"/></span>:
  <span className={styles.visualIcon}><Image src={`/images/business/icons/${asset}.webp`} alt="" aria-hidden="true" width={240} height={asset==='thabo'?240:192} unoptimized onError={()=>setFailed(true)}/></span>;
}


type Props={label:string;items:readonly ModuleTileItem[];activeId?:string;compact?:boolean;visualIcons?:boolean;className?:string;onChoose?:(item:ModuleTileItem)=>void};

/** A single whole-card control: links navigate; buttons open a local workspace function. */
export function ModuleTiles({label,items,activeId,compact=false,visualIcons=true,className='',onChoose}:Props){
 return <nav aria-label={label} className={[styles.grid,compact?styles.compact:'',className].filter(Boolean).join(' ')}>
  {items.filter(item=>item.href||item.onSelect).map(item=>{
   const Icon=iconFor(item),requestedAsset=item.visualIcon??visualIconById[item.id],asset=requestedAsset==='assistant'?'thabo':requestedAsset;
   const active=activeId===item.id;
   const choose=()=>{if(onChoose)onChoose(item);else item.onSelect?.();};
   const content=<>
    <span className={styles.top}>{visualIcons&&asset?<VisualMenuIcon key={asset} asset={asset} item={item}/>:<span className={styles.icon}><Icon size={26} aria-hidden="true"/></span>}<ArrowRight className={styles.arrow} size={18} aria-hidden="true"/></span>
    <span className={styles.copy}><strong>{item.label}</strong>{item.value!==undefined&&<span className={styles.value}>{item.value}</span>}{item.description&&<small>{item.description}</small>}</span>
   </>;
   return item.href?<a key={item.id} data-module-tile className={styles.tile} href={item.href} aria-current={active?'page':undefined} onClick={e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0)choose();}}>{content}</a>:<button key={item.id} data-module-tile type="button" className={styles.tile} aria-current={active?'page':undefined} onClick={choose}>{content}</button>;
  })}
 </nav>;
}
