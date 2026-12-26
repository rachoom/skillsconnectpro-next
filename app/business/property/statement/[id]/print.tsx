'use client';
import doc from '../../rental-document.module.css';
export function PrintStatement({label='Print / save statement'}:{label?:string}={}){return <button className={doc.printButton} onClick={()=>window.print()}>{label}</button>;}
