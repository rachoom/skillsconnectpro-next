import 'server-only';
import {getSupabasePublicConfig} from '@/services/supabase/config';
import {getPayfastConfig} from '@/services/payments/payfast';
export function commercialSandboxConfig(){
 if(process.env.SCP_COMMERCIAL_SANDBOX_ENABLED!=='true'||process.env.VERCEL_ENV!=='preview')return null;
 const config=getPayfastConfig();
 const {url}=getSupabasePublicConfig();
 const staging=process.env.SCP_COMMERCIAL_STAGING_PROJECT_REF;
 const callback=process.env.SCP_COMMERCIAL_SANDBOX_URL;
 const adminUrl=process.env.SUPABASE_URL??url;
 if(config.mode!=='sandbox'||!staging||new URL(url).hostname!==staging+'.supabase.co'||new URL(adminUrl).hostname!==staging+'.supabase.co'||!callback)return null;
 const base=new URL(callback);
 if(base.protocol!=='https:'||base.hostname.endsWith('skillsconnectpro.co.za'))return null;
 return {...config,baseUrl:base.origin};
}
