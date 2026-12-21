// Pure field builder. No network requests or entitlement activation.
// Keep disabled for live checkout until recurring ITN and cancellation are verified.
export function customerRecurringFields({mode,user,plan,reference,baseUrl,merchantId,merchantKey}) {
 if(mode!=='sandbox') throw new Error('Recurring customer checkout is not released');
 if(!user?.id || !user.email) throw new Error('Authenticated customer required');
 if(plan?.code!=='personal_gold_monthly' || plan.priceCents!==6900) throw new Error('Invalid recurring offer');
 if(!reference || !merchantId || !merchantKey) throw new Error('Missing checkout configuration');
 const base=new URL(baseUrl);
 if(base.protocol!=='https:') throw new Error('HTTPS required');
 const name=(user.name||'').trim().split(/\s+/).filter(Boolean);
 const amount=(plan.priceCents/100).toFixed(2);
 return {
 merchant_id:merchantId,merchant_key:merchantKey,
 return_url:new URL('/customer-payment-result?payment='+encodeURIComponent(reference),base).href,
 cancel_url:new URL('/customer-payment-result?payment='+encodeURIComponent(reference)+'&cancelled=1',base).href,
 notify_url:new URL('/api/payments/payfast/itn',base).href,
 name_first:name[0]||'Skills Connect',name_last:name.slice(1).join(' ')||'Customer',email_address:user.email,
 m_payment_id:reference,amount,item_name:'Skills Connect Pro Personal Gold',
 item_description:'Personal Gold monthly subscription',custom_str1:user.id,custom_str2:plan.code,custom_str3:'customer_subscription',
 subscription_type:1,recurring_amount:amount,frequency:3,cycles:0
 };
}
