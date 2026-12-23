'use client';
import {useState} from 'react';
import Link from 'next/link';
import {LockKeyhole,LoaderCircle} from 'lucide-react';
import styles from './plans-hero.module.css';

export function CommercialSandboxForm({code,price,property,organisations}:{code:string;price:number;property:boolean;organisations:{id:string;name:string}[]}){
  const [organisationId,setOrganisationId]=useState(organisations.length===1?organisations[0].id:'');
  const [loading,setLoading]=useState(false),[error,setError]=useState('');
  async function start(){
    setError('');setLoading(true);
    try{
      const response=await fetch('/api/payments/payfast/commercial-checkout',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({plan:code,organisationId,expectedCents:price*100})});
      const payload=await response.json();
      if(!response.ok)throw Error(payload.error||'Unable to start sandbox checkout.');
      if(payload.paymentUrl!=='https://sandbox.payfast.co.za/eng/process')throw Error('Sandbox destination could not be verified.');
      const form=document.createElement('form');form.method='POST';form.action=payload.paymentUrl;
      for(const [name,value] of Object.entries(payload.fields||{})){const input=document.createElement('input');input.type='hidden';input.name=name;input.value=String(value);form.appendChild(input);}
      document.body.appendChild(form);form.submit();
    }catch(err){setError(err instanceof Error?err.message:'Unable to start sandbox checkout.');setLoading(false);}
  }
  return <div className={styles.planForm}>
    {property&&<label>Property organisation<select className={styles.planInput} value={organisationId} onChange={e=>setOrganisationId(e.target.value)}><option value="">Choose your organisation</option>{organisations.map(org=><option key={org.id} value={org.id}>{org.name}</option>)}</select></label>}
    {property&&!organisations.length&&<p className={styles.planTerms}>You must own a test property organisation before starting sandbox checkout.</p>}
    <p className={styles.planTerms}>Sandbox only. No real money is collected and no live access changes. The simulated recurring amount is R{price} each month.</p>
    {error&&<p role="alert" className={styles.planError}>{error}</p>}
    <button type="button" className={styles.detailAction} disabled={loading||(property&&!organisationId)} onClick={start}>{loading?<LoaderCircle className="animate-spin" size={18}/>:<LockKeyhole size={18}/>} {loading?'Opening sandbox…':'Test subscription with PayFast'}</button>
    <p className={styles.planTerms}>For payment and subscription terms, see <Link href="/terms">Skills Connect Pro terms</Link>.</p>
  </div>;
}
