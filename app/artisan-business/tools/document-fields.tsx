import Link from 'next/link';
import type {ReactNode} from 'react';
export const input='mt-1 w-full min-w-0 rounded-xl border border-white/20 bg-[#0c0c0c] px-3 py-3 text-base text-[#f7f1e4] focus:border-amber-300';
export const primary='inline-flex min-h-11 items-center justify-center rounded-xl bg-[#ffe14b] px-4 py-3 font-bold text-[#171305]';
export const secondary='inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300/50 px-4 py-3 font-semibold text-amber-200';
export function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function Field({name,label,value='',type='text',required=false,maxLength,placeholder,step,min,max, multiline=false}: {name:string;label:string;value?:string;type?:string;required?:boolean;maxLength?:number;placeholder?:string;step?:string;min?:string;max?:string;multiline?:boolean}){
 return <label className="block text-sm font-medium text-[#eee5cf]">{label}{multiline?<textarea className={input+' min-h-24'} name={name} defaultValue={value} required={required} maxLength={maxLength} placeholder={placeholder}/>:<input className={input} name={name} type={type} defaultValue={value} required={required} maxLength={maxLength} placeholder={placeholder} step={step} min={min} max={max}/>}</label>;
}
export function Editor({title,children,back='/artisan-business/tools'}:{title:string;children:ReactNode;back?:string}){
 return <main data-provider-suite data-workspace-shell className="min-h-screen bg-[#0b0b0b] px-4 py-6 text-[#f5efe0]"><div className="mx-auto max-w-2xl space-y-5"><Link href={back} className="text-amber-200 underline">← Back</Link><h1 className="text-3xl font-bold">{title}</h1><section className="rounded-2xl border border-amber-300/25 bg-[#171614] p-4 sm:p-7">{children}</section></div></main>;
}