import {NextResponse} from 'next/server';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {loadPropertyWorkspace} from '@/services/propertyWorkspace';
import {readBoundedJson,publicRequestError} from '@/services/publicRequestGuard';
import {maintenanceContractorSelection} from '@/services/maintenanceContractorSelection.mjs';
export const dynamic='force-dynamic';
export async function GET(request:Request){const org=new URL(request.url).searchParams.get('org');if(!org)return NextResponse.json({error:'Select a business.'},{status:400});const r=await loadPropertyWorkspace(org);return NextResponse.json(r.data||{error:r.error},{status:r.status,headers:{'Cache-Control':'private, no-store'}});}
export async function POST(request:Request){
 if(request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Cross-origin request.'},{status:403});
 const {supabase,user}=await getAuthenticatedAccount();if(!user)return NextResponse.json({error:'Sign in required.'},{status:401});
 try{const b=await readBoundedJson(request,12000);if(typeof b.organisationId!=='string'||typeof b.action!=='string'||!b.values||typeof b.values!=='object'||Array.isArray(b.values))return NextResponse.json({error:'Invalid property action.'},{status:400});
  const p=b.values as Record<string,unknown>;
  if(b.action==='notice'||b.action==='tenant_contact'){
   const r=b.action==='notice'?await supabase.rpc('pm_publish_notice',{p_org:b.organisationId,p_tenancy:p.tenancyId,p_body:p.body}):await supabase.rpc('pm_update_contact',{p_org:b.organisationId,p_phone:p.phone,p_email:p.email});
   return NextResponse.json(r.error?{error:r.error.message}:{ok:true},{status:r.error?400:200});
  }
  if(b.action==='maintenance'){
   const selection=maintenanceContractorSelection(p);
   if(!selection)return NextResponse.json({error:'Choose a valid contractor or assign later.'},{status:400});
   const r=await supabase.rpc('pm_create_maintenance_with_contractor',{p_org:b.organisationId,p,p_contractor:selection.contractorId,p_provider:selection.providerId});
   return NextResponse.json(r.error?{error:r.error.message}:{ok:true,data:r.data},{status:r.error?400:200,headers:{'Cache-Control':'private, no-store'}});
  }
  const r=b.action==='logo'?await supabase.rpc('pm_set_logo',{p_org:b.organisationId,p_document:p.documentId}):await supabase.rpc('pm_mutate',{p_org:b.organisationId,p_action:b.action,p});
  return NextResponse.json(r.error?{error:r.error.message}:{ok:true,data:r.data},{status:r.error?400:200,headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return publicRequestError(e)??NextResponse.json({error:'Unable to save the record.'},{status:503});}
}
