/** One named, authorised provider; no marketplace fan-out or contact disclosure. */
export function normaliseBusinessProviderId(value){
 if(typeof value!=='number'&&typeof value!=='string')return null;
 if(!/^\d+$/.test(String(value)))return null;
 const id=Number(value);return Number.isSafeInteger(id)&&id>0&&id<=2147483647?id:null;
}
/** @param {string} org @param {string} [requestId] */
export function businessProviderDirectoryHref(org,requestId){
 const p=new URLSearchParams({org});if(requestId)p.set('request',requestId);
 return '/business/workspace/providers?'+p;
}
/** @param {string} org @param {number} providerId @param {string} [requestId] */
export function businessProviderBookingHref(org,providerId,requestId){
 const p=new URLSearchParams({org});if(requestId)p.set('request',requestId);
 return '/business/workspace/providers/'+providerId+'?'+p;
}
export function validBusinessBookingWindow(start,end,now=Date.now()){
 return Number.isFinite(start)&&Number.isFinite(end)&&start>=now-60000&&start<=now+365*86400000&&end>start&&end-start<=24*3600000;
}
export function providerName(provider){
 return (String(provider.name||'').trim()||[provider.first_name,provider.last_name].filter(Boolean).join(' ').trim()||'SCP provider').slice(0,140);
}
