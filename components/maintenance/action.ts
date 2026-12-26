'use server';

import {getAuthenticatedAccount} from '@/services/supabase/server';
import {requireProviderBusinessAccount} from '@/services/providerBusinessAccess';

function cents(raw:FormDataEntryValue|null) {
  if(typeof raw!=='string'||!/^\d{1,9}([.,]\d{1,2})?$/.test(raw.trim()))return null;
  const [whole,fraction='']=raw.trim().split(/[.,]/);
  return Number(whole)*100+Number(fraction.padEnd(2,'0'));
}

export async function exchangeAction(form:FormData) {
  const action=String(form.get('action'));
  const id=String(form.get('id'));
  if(!['invite','decline','offer','invoice','review'].includes(action)||!/^[-0-9a-f]{36}$/i.test(id)||form.get('confirm')!=='yes')
    return {error:'Confirm this action first.'};
  const account=['invite','review'].includes(action)?await getAuthenticatedAccount():await requireProviderBusinessAccount();
  if(!account.user)return {error:'Please sign in again.'};
  const details:Record<string,unknown>={};
  if(action==='invite'){
    details.provider=Number(form.get('provider'));
    const scope=String(form.get('scope')||'').trim();
    if(!Number.isSafeInteger(details.provider)||scope.length<5||scope.length>600)
      return {error:'Select a provider and describe the work in 5 to 600 characters.'};
    details.scope=scope;
  }
  if(action==='offer'){
    const terms=String(form.get('terms')||'').trim();
    if(terms.length>2000)return {error:'Keep the terms under 2,000 characters.'};
    details.terms=terms;
    let total=0;
    for(const key of ['materials','labour','travel']){
      const amount=cents(form.get(key));
      if(amount===null)return {error:'Use non-negative rand amounts with up to two decimal places.'};
      details[key]=amount;
      total+=amount;
    }
    if(total<=0||total>100000000000)return {error:'Enter a positive quotation total within the allowed range.'};
  }
  const {data,error}=await account.supabase.rpc('maintenance_exchange_action',{
    p_action:action,p_id:id,p_confirm:true,p_details:details
  });
  if(error||!data){
    if(error?.message==='Select a linked, approved provider')return {error:'This provider needs an approved, linked account to receive in-app requests.'};
    if(error?.message==='Reconcile the existing invoice total first')return {error:'This amount differs from the recorded invoice. Reconcile the amounts first.'};
    return {error:'Unable to confirm this action. Refresh and check the current status before trying again.'};
  }
  return {error:null};
}
