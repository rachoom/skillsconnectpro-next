'use client';
import {useEffect,useMemo} from 'react';

/** A new request object represents one navigation action, not a data refresh. */
export type PropertyScrollRequest={target:string};
export function usePropertyAutoScroll(request:PropertyScrollRequest|null){
 useEffect(()=>{
  if(!request)return;
  let second=0;
  const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{
   const target=document.getElementById(request.target);
   const dialog=document.querySelector('dialog[open]');
   // Scroll the assistant's own panel inside its dialog without moving the workspace underneath.
   if(!target||(dialog&&!dialog.contains(target)))return;
   // Focus the section/form, never an input: this avoids opening the mobile keyboard.
   target.focus({preventScroll:true});
   const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
   target.scrollIntoView({block:'start',behavior:reduced?'instant':'smooth'});
  });});
  return ()=>{cancelAnimationFrame(first);if(second)cancelAnimationFrame(second);};
 },[request]);
}
export function PropertyAutoScroll({target}:{target:string}){
 const request=useMemo(()=>({target}),[target]);
 usePropertyAutoScroll(request);
 return null;
}

