import Link from 'next/link';
import { planRecoveryLinks } from '@/services/planRecovery.mjs';

export function PlanRecoveryLinks({ payload }: { payload: unknown }) {
  const links = planRecoveryLinks(payload);
  if (!links.length) return null;
  return <div className="mt-3 flex flex-wrap gap-2">
    {links.map(({href, label}) => <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-lg border border-current px-3 py-2 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">{label}</Link>)}
  </div>;
}
