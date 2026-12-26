import type {ReactNode} from 'react';
import Link from 'next/link';
import {DocumentActions} from './document-actions';
import {dateLabel,documentStatus,footer,zar,type DocumentModel} from './document-model';
export function DocumentView({model:m,controls,back='/artisan-business/tools'}:{model:DocumentModel;controls?:ReactNode;back?:string}){
 const issuer=m.issuer;
 return <main data-provider-document className="min-h-screen bg-[#101010] px-3 py-5 text-[#1b1b1b] print:bg-white print:p-0"><div className="mx-auto max-w-3xl space-y-4">
 <nav className="print:hidden"><Link href={back} className="inline-flex min-h-11 items-center text-amber-200 underline">← Business Tools</Link></nav>
 {controls&&<div className="space-y-3 rounded-xl border border-amber-300/30 bg-[#171614] p-3 text-[#f5efe0] print:hidden">{controls}</div>}
 <DocumentActions model={m}/>
 <article className="rounded-2xl bg-white p-5 shadow-xl sm:p-10 print:rounded-none print:p-4 print:shadow-none" style={{color:'#1b1b1b',colorScheme:'light'}}>
 <header className="border-b-4 pb-5" style={{borderColor:issuer.accent_color}}>
 {issuer.logo_data&&<img src={issuer.logo_data} alt="Business logo" className="mb-3 max-h-24 max-w-[70%] object-contain object-left"/>}
 <h1 className="text-2xl font-black sm:text-4xl" style={{color:'#1b1b1b'}}>{issuer.name}</h1>
 <div className="mt-2 whitespace-pre-wrap text-sm">{issuer.address&&<p>{issuer.address}</p>}{issuer.phone&&<p>{issuer.phone}</p>}{issuer.email&&<p>{issuer.email}</p>}{issuer.registration_number&&<p>Registration: {issuer.registration_number}</p>}{issuer.vat_number&&<p>VAT registration: {issuer.vat_number}</p>}</div>
 </header>
 <section className="mt-5 flex flex-wrap justify-between gap-3"><div><h2 className="text-2xl font-black uppercase" style={{color:'#1b1b1b'}}>{m.kind}</h2><p className="mt-1 font-semibold">{m.number}</p></div><div className="text-sm"><p><b>Date:</b> {dateLabel(m.date)}</p>{m.deadline&&<p><b>{m.kind==='quotation'?'Valid until':'Due'}:</b> {dateLabel(m.deadline)}</p>}<p><b>Status:</b> {documentStatus(m.status)}</p></div></section>
 <section className="mt-6"><p className="text-xs font-bold uppercase tracking-wide text-[#666]">{m.kind==='quotation'?'Prepared for':'Bill to'}</p><h3 className="mt-1 text-lg font-bold" style={{color:'#1b1b1b'}}>{m.customer.name}</h3><p className="whitespace-pre-wrap text-sm">{m.customer.address}</p><p className="text-sm">{m.customer.email}</p><p className="text-sm">{m.customer.phone}</p></section>
 <section className="mt-7"><h3 className="text-lg font-bold" style={{color:'#1b1b1b'}}>{m.title}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{m.description}</p></section>
 <table className="mt-6 w-full border-collapse text-sm"><thead><tr style={{borderBottom:'2px solid '+issuer.accent_color}}><th className="py-3 text-left">Description</th><th className="py-3 text-right">Amount</th></tr></thead><tbody>{m.rows.map(row=><tr className="border-b border-[#ddd]" key={row.label}><td className="py-3">{row.label}</td><td className="py-3 text-right">{zar(row.cents)}</td></tr>)}<tr className="font-extrabold"><td className="py-4">{m.totalLabel}</td><td className="py-4 text-right text-lg">{zar(m.total)}</td></tr></tbody></table>
 {m.terms&&<section className="mt-5"><h3 className="font-bold" style={{color:'#1b1b1b'}}>Terms</h3><p className="whitespace-pre-wrap text-sm">{m.terms}</p></section>}
 {m.kind==='invoice'&&issuer.payment_instructions&&<section className="mt-5 rounded-lg bg-[#f5f5f5] p-4"><h3 className="font-bold" style={{color:'#1b1b1b'}}>Payment instructions</h3><p className="whitespace-pre-wrap text-sm">{issuer.payment_instructions}</p></section>}
 <footer className="mt-9 border-t border-[#ddd] pt-4 text-xs leading-5 text-[#666]"><p>{footer(m.kind)}</p><p className="mt-2 font-semibold">Powered by Skills Connect Pro</p></footer>
 </article></div></main>;
}