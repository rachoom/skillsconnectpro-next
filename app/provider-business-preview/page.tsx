import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ProviderBusinessDemo from './demo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title:'Provider Business Suite · Interactive preview', robots:{index:false,follow:false} };

export default function Page() {
  // This fictional-data preview is intentionally unavailable in production.
  if(process.env.VERCEL_ENV !== 'preview') notFound();
  return <ProviderBusinessDemo />;
}
