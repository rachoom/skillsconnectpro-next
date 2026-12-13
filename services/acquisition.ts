import {LOCAL_SERVICES} from './localServiceCatalog';
import {supabase} from './supabase';
export const ACQUISITION_COOKIE='scp_acquisition_v1';
export const referralId=(value:string)=>/^[1-9][0-9]{0,9}$/.test(value)&&Number(value)<=2147483647?Number(value):null;
export const localCampaign=(value:string)=>LOCAL_SERVICES.find(s=>s.trade+'_'+s.area===value);
export async function publicReferralProvider(id:number){
 const {data,error}=await supabase.from('artisans').select('id,name,first_name,last_name,category,location').eq('status','active').eq('id',id).maybeSingle();
 if(error)throw error;
 return data?{id:data.id,name:data.name?.trim()||[data.first_name,data.last_name].filter(Boolean).join(' ')||'Local provider',category:data.category||'Local services',location:data.location||''}:null;
}
export type Acquisition={source:'local_service';campaign:string}|{source:'provider_referral';providerId:number};
export async function resolveAcquisition(value:string|undefined):Promise<Acquisition|null>{
 if(!value||value.length>100)return null;
 if(value.startsWith('local:')){const campaign=value.slice(6);return localCampaign(campaign)?{source:'local_service',campaign}:null;}
 if(value.startsWith('provider:')){const id=referralId(value.slice(9));if(id&&await publicReferralProvider(id))return {source:'provider_referral',providerId:id};}
 return null;
}
