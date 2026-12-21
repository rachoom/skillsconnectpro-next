import 'server-only';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';

// Call only after the document and provider ownership have been checked.
// Staging lacks optional production profile fields; the core issuer identity is shared.
export async function getProviderBusinessDocumentIssuer(providerId: number) {
  const admin = getSupabaseAdmin();
  const { data: core, error } = await admin.from('artisans')
    .select('first_name,last_name,phone,email').eq('id', providerId).maybeSingle();
  if (error || !core) return null;
  const coreName = [core.first_name, core.last_name].filter(Boolean).join(' ').trim();
  const { data: details } = process.env.VERCEL_ENV === 'preview' ? { data: null } : await admin.from('artisans')
    .select('name,location,address').eq('id', providerId).maybeSingle();
  const name = String(details?.name || coreName).trim();
  if (!name) return null;
  return { name, phone: core.phone, email: core.email, location: details?.address || details?.location || '' };
}
