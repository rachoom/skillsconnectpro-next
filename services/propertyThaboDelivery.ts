import {getSupabaseAdmin} from './supabaseAdmin';
import {bodyComponent,getMetaWhatsAppConfiguration,publicMarketplaceUrl,sendMetaWhatsAppTemplate} from './marketplace/metaWhatsApp';
type Message={id:string;organisation_id:string;purpose:string;channel:string;recipient:string;subject:string;body:string;params:string[]};
const templateVars:Record<string,string>={ext_quote_request:'THABO_QUOTE_REQUEST_TEMPLATE',ext_invite:'THABO_QUOTE_INVITE_TEMPLATE',ext_cancellation:'THABO_CANCEL_BOOKING_TEMPLATE',ext_booking:'META_WHATSAPP_BOOKING_TEMPLATE_NAME'};
/** Called only after an actor/org bound explicit confirmation. Separate production flag.
 *  A provider acknowledgement is submission, not delivered/accepted by recipient. */
export async function dispatchReviewedWorkflow(org:string,actor:string,proposal:string,purpose:string){
 if(process.env.THABO_OUTBOUND_DELIVERY_ENABLED!=='true')return;
 const email=purpose==='ext_statement';
 const template=process.env[templateVars[purpose]??'']?.trim();
 const language=(purpose==='ext_booking'?process.env.META_WHATSAPP_BOOKING_TEMPLATE_LANGUAGE:process.env.THABO_WHATSAPP_TEMPLATE_LANGUAGE)?.trim();
 const config=email?null:getMetaWhatsAppConfiguration('Thabo reviewed outbound');
 const apiKey=process.env.RESEND_API_KEY?.trim(),from=process.env.THABO_STATEMENT_FROM_EMAIL?.trim();
 if(email?(!apiKey||!from):(!config||!template||!language))return;
 const db=getSupabaseAdmin();
 const claimed=await db.rpc('pm_thabo_claim_outbox',{p_org:org,p_actor:actor,p_proposal:proposal});
 if(claimed.error||!Array.isArray(claimed.data))return;
 // At most three reviewed recipients. An interrupted attempt is never retried automatically.
 await Promise.all((claimed.data as Message[]).map(async r=>{
  let state='unknown',id:string|null=null;
  try{
   if(r.organisation_id!==org||r.purpose!==purpose||r.channel!==(email?'email':'whatsapp'))throw Error('Invalid reviewed delivery');
   if(email){
    const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':'scp-thabo-'+r.id},body:JSON.stringify({from,to:[r.recipient],subject:r.subject,text:r.body})});
    const payload=await response.json().catch(()=>null);
    if(response.ok&&typeof payload?.id==='string'){state='submitted';id=payload.id;}else if(response.status>=400&&response.status<500)state='failed';
   }else{
    const params=[...r.params];
    if(purpose==='ext_booking'){
     if(params.length!==4||!/^[A-Za-z0-9_-]{43}$/.test(params[3]))throw Error('Invalid booking response token');
     params[3]=publicMarketplaceUrl()+'/business/booking/'+encodeURIComponent(params[3]);
    }else if(params.length!==2)throw Error('Invalid approved message schema');
    if(!/^27\d{9}$/.test(r.recipient))throw Error('Invalid recipient');
    const result=await sendMetaWhatsAppTemplate({config:config!,to:r.recipient,templateName:template!,templateLanguage:language!,components:[bodyComponent(params)]});
    if(result.status==='sent'){state='submitted';id=result.externalMessageId;}
    // Unknown rather than false failure if Meta did not return a message ID.
   }
  }catch{/* Transport failure is ambiguous. No automatic retry. */}
  await db.rpc('pm_thabo_finish_delivery',{p_org:org,p_id:r.id,p_state:state,p_provider_id:id});
 }));
}
