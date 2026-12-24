'use client';
import {useState} from 'react';
import {jsPDF} from 'jspdf';
import {dateLabel,documentStatus,footer,zar,type DocumentModel} from './document-model';

function pdf(model:DocumentModel){
 const doc=new jsPDF({unit:'mm',format:'a4'});
 const width=180;let y=17;
 const ensure=(height:number)=>{if(y+height>278){doc.addPage();y=17;}};
 const paragraph=(value:string,size=10,bold=false)=>{
   if(!value)return;
   doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(26,26,26);
   const lineHeight=size*0.43+1.2;
   for(const line of doc.splitTextToSize(value,width) as string[]){ensure(lineHeight);doc.text(line,15,y);y+=lineHeight;}
 };
 const line=()=>{ensure(7);doc.setDrawColor(model.issuer.accent_color);doc.setLineWidth(0.8);doc.line(15,y,195,y);y+=7;};
 const issuer=model.issuer;
 if(issuer.logo_data){try{const props=doc.getImageProperties(issuer.logo_data);const ratio=Math.min(48/props.width,24/props.height);doc.addImage(issuer.logo_data,issuer.logo_data.startsWith('data:image/png')?'PNG':'JPEG',15,y-4,props.width*ratio,props.height*ratio);y+=props.height*ratio+3;}catch{/* Invalid logo never prevents export. */}}
 paragraph(issuer.name,23,true);paragraph(issuer.address);paragraph([issuer.phone,issuer.email].filter(Boolean).join(' | '));
 if(issuer.registration_number)paragraph('Registration: '+issuer.registration_number);if(issuer.vat_number)paragraph('VAT registration: '+issuer.vat_number);
 y+=3;line();paragraph(model.kind.toUpperCase(),19,true);paragraph(model.number,13,true);paragraph('Date: '+dateLabel(model.date));if(model.deadline)paragraph((model.kind==='quotation'?'Valid until: ':'Due: ')+dateLabel(model.deadline));paragraph(documentStatus(model.status),10,true);y+=5;
 paragraph(model.kind==='quotation'?'Prepared for':'Bill to',11,true);paragraph(model.customer.name,13,true);paragraph(model.customer.address||'');paragraph([model.customer.phone,model.customer.email].filter(Boolean).join(' | '));y+=5;
 paragraph(model.title,14,true);paragraph(model.description);y+=4;
 for(const row of model.rows){ensure(10);doc.setFont('helvetica','normal');doc.setFontSize(11);doc.text(row.label,15,y);doc.text(zar(row.cents),195,y,{align:'right'});y+=8;}
 line();ensure(11);doc.setFont('helvetica','bold');doc.setFontSize(13);doc.text(model.totalLabel,15,y);doc.text(zar(model.total),195,y,{align:'right'});y+=12;
 if(model.terms){paragraph('Terms',12,true);paragraph(model.terms);y+=5;}
 if(model.kind==='invoice'&&issuer.payment_instructions){paragraph('Payment instructions',12,true);paragraph(issuer.payment_instructions);y+=5;}
 paragraph(footer(model.kind),9);
 const count=doc.getNumberOfPages();for(let i=1;i<=count;i++){doc.setPage(i);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(110,110,110);doc.text('Powered by Skills Connect Pro',15,289);doc.text(i+' / '+count,195,289,{align:'right'});}
 return doc;
}
export function DocumentActions({model}:{model:DocumentModel}){
 const [notice,setNotice]=useState('');
 const filename=(model.kind+'-'+model.number).replace(/[^a-zA-Z0-9._-]/g,'-')+'.pdf';
 function download(){try{pdf(model).save(filename);setNotice('PDF downloaded. You can attach it to a WhatsApp message or email.');}catch{setNotice('Unable to create PDF. Please use Print / save as PDF.');}}
 async function share(){
 try{const doc=pdf(model);const file=new File([doc.output('blob')],filename,{type:'application/pdf'});
 if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:model.kind+' '+model.number});setNotice('PDF passed to your device share menu.');}
 else{doc.save(filename);setNotice('PDF downloaded. Attach it to WhatsApp or email on your device.');}}
 catch(e){if(e instanceof Error&&e.name==='AbortError')return;download();}
 }
 return <div className="space-y-2 print:hidden"><div className="grid grid-cols-1 gap-2 sm:grid-cols-3"><button type="button" className="min-h-12 rounded-xl bg-[#ffe14b] px-4 py-3 font-bold text-[#171305]" onClick={download}>Download PDF</button>{model.status!=='draft'&&<button type="button" className="min-h-12 rounded-xl bg-[#ffe14b] px-4 py-3 font-bold text-[#171305]" onClick={share}>Share PDF · WhatsApp / email</button>}<button type="button" className="min-h-12 rounded-xl border border-amber-300/50 px-4 py-3 text-amber-200" onClick={()=>window.print()}>Print / save as PDF</button></div>{notice&&<p role="status" className="text-sm text-amber-100">{notice}</p>}</div>;
}