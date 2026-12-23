import 'server-only';
import {getSupabasePublicConfig} from '@/services/supabase/config';
import {getPayfastConfig} from '@/services/payments/payfast';

// Explicit opt-in, a dedicated staging database and the sandbox gateway are mandatory.
export function commercialSandboxConfig(){
  if(process.env.SCP_COMMERCIAL_SANDBOX_ENABLED!=='true'||process.env.VERCEL_ENV!=='preview')return null;
  try{
    const config=getPayfastConfig();
    const {url}=getSupabasePublicConfig();
    const staging=process.env.SCP_COMMERCIAL_STAGING_PROJECT_REF;
    const callback=process.env.SCP_COMMERCIAL_SANDBOX_URL;
    const adminUrl=process.env.SUPABASE_URL??url;
    if(config.mode!=='sandbox'||!staging||new URL(url).hostname!==staging+'.supabase.co'||new URL(adminUrl).hostname!==staging+'.supabase.co'||!callback)return null;
    const base=new URL(callback);
    if(base.protocol!=='https:'||base.hostname.endsWith('skillsconnectpro.co.za')||base.username||base.password||base.pathname!=='/'||base.search||base.hash)return null;
    return {...config,baseUrl:base.origin};
  }catch{return null;}
}
