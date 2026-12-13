import type { Metadata } from 'next';
import Link from 'next/link';
import { ControlledProviderDirectory } from '../../components/ControlledProviderDirectory';

export const metadata: Metadata = {
  title: 'Browse and Invite Local Providers | Skills Connect Pro',
  description: 'Explore controlled provider profiles and invite suitable local professionals through a tracked Skills Connect Pro project request.',
};

export default function BrowseProvidersPage() {
  return <><ControlledProviderDirectory /><footer className="mx-auto max-w-5xl px-4 py-6 text-center"><Link href="/services" className="inline-flex min-h-11 items-center rounded-xl border border-amber-500 px-4 py-2 text-sm font-bold">Explore local services by trade and area →</Link></footer></>;
}
