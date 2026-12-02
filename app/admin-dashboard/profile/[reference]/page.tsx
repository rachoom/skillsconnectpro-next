import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ClaimProfile } from '@/components/ClaimProfile';
import { isProviderAdminRequest } from '@/services/providerAdminSession';

export const dynamic = 'force-dynamic';

export default async function AdminProviderProfilePage({ params }: { params: Promise<{ reference: string }> }) {
  const request = new Request('http://localhost', { headers: await headers() });
  if (!isProviderAdminRequest(request)) redirect('/admin-dashboard');

  const { reference } = await params;
  return <ClaimProfile key={reference} adminReference={reference} />;
}
