'use client';
import {useState} from 'react';
import {DocumentView} from '../artisan-business/tools/document-view';
import {normalizeIssuer,type DocumentModel} from '../artisan-business/tools/document-model';
export default function Demo(){
 const [name,setName]=useState('Mandla Home Services'),[number,setNumber]=useState('MHS-00001'),[date,setDate]=useState('2026-12-22'),[until,setUntil]=useState('2027-01-05'),[accent,setAccent]=useState('#D5B146'),[logo,setLogo]=useState(''),[kind,setKind]=useState<'quotation'|'invoice'>('quotation'),[terms,setTerms]=useState('50% deposit before work begins.'),[bank,setBank]=useState('Arrange payment directly with your service provider.');
 const model:DocumentModel={kind,number,date,deadline:until,status:kind==='quotation'?'sent':'issued',issuer:normalizeIssuer({name,address:'Ekurhuleni, Gauteng',phone:'010 000 0000',email:'hello@example.com',accent_color:accent,logo_data:logo,payment_instructions:bank}),customer:{name:'Sample Customer',address:'Ekurhuleni'},title:'Interior painting',description:'Preparation and painting of two rooms.',rows:[{label:'Materials',cents:120000},{label:'Labour',cents:180000},{label:'Transport',cents:25000}],total:325000,totalLabel:kind==='quotation'?'Total quoted':'Outstanding balance',terms};
 const style='mt-1 w-full rounded-xl border border-white/20 bg-[#0c0c0c] px-3 py-3 text-base text-white';
 return <DocumentView model={model} back="/provider-document-preview" controls={<><h2 className="text-xl font-bold">Professional document preview</h2><p className="text-sm">Staging demonstration only — fictional records. Change the details below, then download or share the sample PDF.</p><div className="grid gap-3 sm:grid-cols-2">
 <label>Document type<select className={style} value={kind} onChange={e=>{const k=e.target.value as 'quotation'|'invoice';setKind(k);setNumber(k==='invoice'?'MHSI-00001':'MHS-00001');}}><option value="quotation">Quotation</option><option value="invoice">Invoice</option></select></label>
 <label>Business name<input className={style} value={name} maxLength={140} onChange={e=>setName(e.target.value)}/></label>
 <label>Document number<input className={style} value={number} onChange={e=>setNumber(e.target.value)}/></label>
 <label>Document date<input type="date" className={style} value={date} onChange={e=>{if(e.target.value)setDate(e.target.value);}}/></label>
 <label>{kind==='quotation'?'Valid until':'Due date'}<input type="date" className={style} value={until} onChange={e=>setUntil(e.target.value)}/></label>
 <label>Accent colour<input type="color" className={style+' h-12'} value={accent} onChange={e=>setAccent(e.target.value)}/></label>
 <label>Business logo (PNG/JPEG, max 200 KB)<input className={style} type="file" accept="image/png,image/jpeg" onChange={e=>{const file=e.target.files?.[0];if(file&&file.size<=204800){const reader=new FileReader();reader.onload=()=>setLogo(String(reader.result));reader.readAsDataURL(file);}}}/></label>
 <label>Terms<textarea className={style} value={terms} onChange={e=>setTerms(e.target.value)}/></label>
 {kind==='invoice'&&<label>Payment instructions<textarea className={style} value={bank} onChange={e=>setBank(e.target.value)}/></label>}</div></>}/>;
}