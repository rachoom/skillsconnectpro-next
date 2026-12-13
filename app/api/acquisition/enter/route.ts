import {NextResponse} from 'next/server';
import {ACQUISITION_COOKIE,localCampaign,referralId,publicReferralProvider} from '@/services/acquisition';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const url=new URL(request.url),source=url.searchParams.get('source'),key=url.searchParams.get('key')||'',mode=url.searchParams.get('mode');
 let destination='/get-help',cookie='';
 try{
 if(source==='local_service'){
 const s=localCampaign(key);
 if(s){const prompt='I need '+s.label.toLowerCase()+' in '+s.place+', Ekurhuleni.';cookie='local:'+key;destination=(mode==='assistant'?'/assistant?prompt=':'/get-help?description=')+encodeURIComponent(prompt)+'&utm_source=local_service&utm_medium=organic_landing&utm_campaign='+encodeURIComponent(key);}
 }else if(source==='provider_referral'){
 const id=referralId(key),p=id?await publicReferralProvider(id):null;
 if(p){cookie='provider:'+id;destination=mode==='profile'?'/browse-providers?provider='+id:mode==='assistant'?'/assistant':'/get-help';}
 }
 }catch{console.error('Acquisition entry lookup unavailable');}
 const response=NextResponse.redirect(new URL(destination,'https://www.skillsconnectpro.co.za'),303);
 response.headers.set('Cache-Control','private, no-store');
 if(cookie)response.cookies.set(ACQUISITION_COOKIE,cookie,{httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:3600});
 return response;
}
