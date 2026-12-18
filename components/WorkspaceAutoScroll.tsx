'use client';
import {useEffect,useMemo} from 'react';
export type WorkspaceScrollRequest={target:string;preferHash?:boolean};
export function useWorkspaceAutoScroll(request:WorkspaceScrollRequest|null){
 useEffect(()=>{
  if(!request)return;
  let second=0;
  const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{
   if(document.querySelector('dialog[open]'))return;
   let hash='';if(request.preferHash){try{hash=decodeURIComponent(window.location.hash.slice(1));}catch{}}
   const target=(hash&&document.getElementById(hash))||document.getElementById(request.target);
   if(!target)return;
   target.focus({preventScroll:true});
   target.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  });});
  return ()=>{cancelAnimationFrame(first);if(second)cancelAnimationFrame(second);};
 },[request]);
}
export function WorkspaceAutoScroll({target,preferHash=false}:{target:string;preferHash?:boolean}){
 const request=useMemo(()=>({target,preferHash}),[target,preferHash]);
 useWorkspaceAutoScroll(request);
 return null;
}
