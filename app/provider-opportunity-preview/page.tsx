import { notFound } from 'next/navigation';
export const dynamic='force-dynamic';
import { CalendarClock, Clock3, MapPin, ShieldCheck, Wrench } from 'lucide-react';
import { ProviderReplyShortcut } from '@/components/ProviderReply';
import { OpportunityResponseForm } from '../provider-opportunity/[token]/opportunity-response-form';
import polish from '../provider-opportunity/[token]/provider-opportunity-polish.module.css';
import ThemeShell from '../provider-opportunity/[token]/theme-shell';

export const metadata = {
  title: 'Provider Reply Preview | Skills Connect Pro',
  robots: { index: false, follow: false },
};

export default function ProviderOpportunityPreviewPage() {
  if(process.env.VERCEL_ENV!=='preview'&&process.env.NODE_ENV!=='development')notFound();
  return <ThemeShell><OpportunityExample /></ThemeShell>;
}

function OpportunityExample() {
  return (
    <main className={`${polish.scope} min-h-screen bg-[#9FCB8A] px-4 py-5 text-[#203020] md:px-8 md:py-8`}>
      <div className="mx-auto max-w-4xl">
        <header data-provider-header className="mb-4 rounded-[1.75rem] border-2 border-[#D3A826] bg-[#FFF0A8] p-5 shadow-xl shadow-[#355332]/20 md:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-[#5B4300]">
              <ShieldCheck size={15} /> Skills Connect Pro
            </div>
            <span className="rounded-full border border-[#D3A826] bg-[#FFE067] px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#4A3600]">
              Interactive preview · sample job
            </span>
          </div>
          <h1 className="mt-4 text-3xl font-black leading-tight md:text-4xl">Kitchen tap leaking badly</h1>
          <p className="mt-2 text-sm leading-6 text-[#4F5D4A]">Hi Thabo. Can you assist with this job? <span data-vernac-inline>· Ungakwazi yini ukwenza lo msebenzi?</span></p>
          <div data-opportunity-meta className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold uppercase tracking-wider">
            <span className="rounded-xl bg-[#FFFFFF]/80 px-3 py-2">Plumbing</span>
            <span className="rounded-xl bg-[#FFD45C] px-3 py-2 text-[#4A3500]">Urgent</span>
            <span className="flex items-center gap-1 rounded-xl bg-[#FFFFFF]/80 px-3 py-2"><MapPin size={13} /> Benoni</span>
          </div>
          <div className="mt-4"><ProviderReplyShortcut /></div>
        </header>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_390px]">
          <section className="space-y-4">
            <article data-provider-job-card className="rounded-[1.75rem] border-2 border-[#7CAD6E] bg-[#FFF9E8] p-5 shadow-lg shadow-[#355332]/15 md:p-6">
              <div className="flex items-center gap-3"><Wrench className="text-[#B07800]" size={19} /><div><h2 className="text-lg font-black">Job overview</h2><span data-vernac>Imininingwane yomsebenzi</span></div></div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#3E493A]">
                The kitchen tap is leaking continuously from the base and the customer would like it inspected and repaired as soon as possible.
              </p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <div data-job-fact className="rounded-2xl bg-[#EAF3DE] p-3.5">
                  <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[#60705A]"><CalendarClock size={13} /> Preferred time <span data-vernac-inline>· Isikhathi esithandwayo</span></p>
                  <p className="mt-1.5 text-sm font-bold">Today · Flexible</p>
                </div>
                <div data-job-fact className="rounded-2xl bg-[#EAF3DE] p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#60705A]">Customer estimate <span data-vernac-inline>· Isilinganiso sekhasimende</span></p>
                  <p className="mt-1.5 text-sm font-bold">Not supplied</p>
                </div>
              </div>
              <details className="mt-4 rounded-2xl border border-[#B8CFAE] bg-[#F3F8ED] p-4">
                <summary className="cursor-pointer text-xs font-black uppercase tracking-wider text-[#52644E]">View preliminary assessment</summary>
                <p className="mt-3 text-sm leading-6 text-[#3E493A]">Likely tap fitting or seal failure. An on-site inspection is recommended before final quotation.</p>
              </details>
              <p className="mt-4 flex items-center gap-2 text-xs text-[#65735E]"><Clock3 size={14} /> Reply within about 30 minutes</p>
            </article>
          </section>

          <OpportunityResponseForm urgency="urgent" preview />
        </div>
      </div>
    </main>
  );
}
