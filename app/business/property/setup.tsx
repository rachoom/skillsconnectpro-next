'use client';
import {useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import s from './property.module.css';
import {PropertyAutoScroll} from './property-auto-scroll';
import {ModuleTiles} from '@/components/ModuleTiles';
import {propertyWorkspaceHref} from '@/services/propertyNavigation.mjs';

export function PropertyWorkspaceSetup({existing,requestedTab='',requestedFilter=''}:{existing:boolean;requestedTab?:string;requestedFilter?:string}){
 const [name,setName]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const submitting=useRef(false);
 async function create(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(submitting.current)return;
  const value=name.trim();if(value.length<2||value.length>140){setMessage('Enter a workspace name between 2 and 140 characters.');return;}
  submitting.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/business/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'create_organisation',name:value,industry:'Property management'})});
   const body=await response.json();
   if(!response.ok)throw Error(body.error||'Unable to create the workspace.');
   if(typeof body.data!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.data)))throw Error('Workspace creation could not be confirmed. Check your business workspaces before trying again.');
   // The separate activation call is idempotent. If it fails, the existing activation screen can resume it.
   const org=body.data;
   try{await fetch('/api/business/property',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organisationId:org,action:'activate',values:{}})});}finally{window.location.assign(propertyWorkspaceHref({org,tab:requestedTab,filter:requestedFilter}));}
  }catch(e){setMessage(e instanceof Error?e.message:'Unable to create your workspace. Check your business accounts before retrying.');}
  finally{submitting.current=false;setBusy(false);}
 }
 return <main className={s.page} data-workspace-shell><header className={s.header}><Link href="/business/workspace">← SCP Business</Link><Link href="/">Home</Link></header><div className={s.shell}>
  <div className={s.setupHero}><div className={s.setupCopy}><span className={s.kicker}>SCP Property Management</span><h1>Make it yours.</h1><p>Start with your own business name. Your private workspace begins empty, ready for your properties, tenants and team.</p></div><div className={s.setupPhoto} aria-hidden="true"/></div>
  <PropertyAutoScroll target="pm-form-setup"/><form id="pm-form-setup" tabIndex={-1} data-property-scroll-target className={s.form+' '+s.setupForm} onSubmit={create}><h2>Set up your property business</h2><label>Business or portfolio name<input name="name" placeholder="e.g. Sunrise Property Management" value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={140} autoComplete="organization"/></label><p className={s.fine}>Your name will appear on your property workspace. You can personalise its logo, colours and contact information in Settings. Existing business records are not copied.</p><button className={s.primary} disabled={busy}>{busy?'Creating your private workspace…':'Create my property workspace'}</button>{message&&<p className={s.notice} role="alert">{message}</p>}{existing&&<ModuleTiles compact label="Existing workspaces" items={[{id:'sites',label:'Return to my existing workspaces',href:propertyWorkspaceHref({tab:requestedTab,filter:requestedFilter})}]}/>}</form>
 </div></main>;
}
