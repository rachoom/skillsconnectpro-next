import 'server-only';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {getSupabaseAdmin} from '@/services/supabaseAdmin';
import {commercialSandboxConfig} from '@/services/payments/commercialSandbox';
type Product='personal'|'contractor'|'property';
export async function resolveCommercialEntitlement(product:Product,organisationId?:string){
 // Preserve pilot entitlements and existing functionality outside the isolated
 // commercial sandbox. Never infer paid access from a client-supplied plan.
 if(!commercialSandboxConfig())return null;
 const {supabase,user}=await getAuthenticatedAccount();if(!user)return null;
 const db=getSupabaseAdmin(),now=new Date().toISOString();
 if(product==='contractor'){
  const role=await supabase.from('account_roles').select('linked_artisan_id').eq('user_id',user.id).eq('role','artisan').eq('status','active').maybeSingle();
  if(role.error||!role.data?.linked_artisan_id)return null;
  const p=await db.from('subscription_entitlements').select('id').eq('subject_type','provider').eq('subject_id',String(role.data.linked_artisan_id)).eq('plan_code','growth_monthly').eq('status','active').lte('starts_at',now).gt('ends_at',now).limit(1).maybeSingle();
  return p.data?{accountId:'provider:'+role.data.linked_artisan_id,planCode:'growth_monthly'}:null;
 }
 if(product==='property'){
  if(!organisationId)return null;
  const role=await supabase.from('business_memberships').select('role').eq('organisation_id',organisationId).eq('user_id',user.id).maybeSingle();
  if(role.error||!['owner','manager','coordinator'].includes(role.data?.role??''))return null;
 }
 const subject=product==='personal'?user.id:organisationId!;
 const code=product==='personal'?'personal_gold_monthly':'property_gold';
 const p=await db.from('scp_recurring_contracts').select('reference').eq('subject_type',product==='personal'?'account':'property').eq('subject_id',subject).eq('plan_code',code).eq('mode','sandbox').in('status',['active','past_due','cancelled']).gt('paid_through',now).limit(1).maybeSingle();
 return p.data?{accountId:product+':'+subject,planCode:code}:null;
}
