import { notFound } from 'next/navigation';
export const dynamic='force-dynamic';
import { ClaimProfile } from '../../components/ClaimProfile';
export const metadata = { title: 'Provider profile design preview | Skills Connect Pro', robots: { index: false, follow: false } };
export default function ProviderClaimPreview() {
  if(process.env.VERCEL_ENV!=='preview'&&process.env.NODE_ENV!=='development')notFound(); return <ClaimProfile preview />; }
