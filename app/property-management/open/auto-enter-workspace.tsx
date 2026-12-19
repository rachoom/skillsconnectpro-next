'use client';
import {useEffect} from 'react';
// Social crawlers read the public image and metadata. A real visitor proceeds
// directly to the private workspace (and its normal, secure sign-in check).
export function AutoEnterWorkspace({destination}:{destination:string}){
 useEffect(()=>{
  window.location.replace(destination);
 },[destination]);
 return null;
}
