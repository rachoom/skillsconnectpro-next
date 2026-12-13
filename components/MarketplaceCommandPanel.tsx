'use client';
import { useEffect,useState } from 'react';
import { MarketplaceInterventionPanel } from './MarketplaceInterventionPanel';
import {AcquisitionPanel} from './AcquisitionPanel';
import { ProjectRegisterPanel } from './ProjectRegisterPanel';
import { CommercialIntelligencePanel } from './CommercialIntelligencePanel';
import { ProviderEngagementPanel } from './ProviderEngagementPanel';
import { Activity,RefreshCw,Target,ShieldCheck,Users } from 'lucide-react';
type Snapshot={checkedAt:string;since:string;providers:{profiles:number;approved:number;claimed:number;target:number};fulfilment:{recordedCompletions:number;verifiedCompletions:number;classifiedCompletions:number;target:number};activity:{submitted:number;invited:number;delivered:number;responses:number;selections:number;failed:number;open:number}};
export function MarketplaceCommandPanel(){
  const [data,setData]=useState<Snapshot|null>(null);
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');setData(null);
    fetch('/api/provider-admin/marketplace-command',{cache:'no-store',credentials:'same-origin',signal:controller.signal}).then(async response=>{
      const result=await response.json();if(!response.ok)throw new Error(result.error||'Unable to load marketplace counters.');
      if(!controller.signal.aborted)setData(result);
    }).catch(reason=>{if(!controller.signal.aborted)setError(reason instanceof Error?reason.message:'Unable to load counters.');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[revision]);
  const pct=data?Math.min(100,data.providers.approved/data.providers.target*100):0;
  return <section className="space-y-5 rounded-2xl border border-white/10 bg-zinc-900 p-4 text-white sm:p-6">
    <header id="command-overview" className="scroll-mt-24 flex flex-wrap items-start justify-between gap-3"><div><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300"><ShieldCheck size={16}/> Private business intelligence</p><h2 className="mt-2 text-2xl font-black">Marketplace Command Centre</h2><p className="mt-2 text-sm text-zinc-300">Live database counts and strategic progress. Internal administration only.</p></div><button type="button" disabled={loading} onClick={()=>setRevision(x=>x+1)} className="flex min-h-12 items-center gap-2 rounded-xl border border-zinc-600 px-4 text-sm font-bold disabled:opacity-50"><RefreshCw size={16}/> Refresh</button></header>
    <nav aria-label="Command Centre shortcuts" className="sticky top-0 z-20 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-zinc-950 p-2 sm:grid-cols-6">{[['Overview','command-overview'],['Interventions','command-interventions'],['Providers','command-providers'],['Commercial','command-commercial'],['Growth','command-growth'],['Project register','command-register']].map(([label,id])=><a key={id} href={'#'+id} className="flex min-h-11 items-center justify-center rounded-lg border border-zinc-700 px-2 text-center text-xs font-bold text-amber-200 hover:border-amber-400">{label}</a>)}</nav>
    {loading&&<p role="status">Loading live marketplace counters…</p>}{error&&<p role="alert" className="rounded-xl border border-red-400/40 bg-red-950 p-3 text-sm">{error}</p>}
    {data&&<>
      <div className="grid gap-3 lg:grid-cols-2">
        <article className="min-w-0 rounded-2xl border border-amber-400/40 bg-zinc-950 p-4"><p className="flex items-center gap-2 text-sm font-bold text-amber-300"><Users size={18}/> Road to 700 Providers</p><p className="mt-3 text-3xl font-black">{data.providers.approved} <span className="text-base text-zinc-400">/ {data.providers.target}</span></p><progress className="mt-3 h-3 w-full accent-amber-400" max={data.providers.target} value={Math.min(data.providers.approved,data.providers.target)} aria-label="Approved active provider target progress"/><p className="mt-2 text-sm text-zinc-300">{pct.toFixed(1)}% · {Math.max(0,data.providers.target-data.providers.approved)} remaining</p><p className="mt-2 text-xs leading-5 text-zinc-400">{data.providers.profiles} total profile records · {data.providers.claimed} approved active profiles marked claimed. Profile counts are not unique-person verification.</p></article>
        <article className="min-w-0 rounded-2xl border border-amber-400/40 bg-zinc-950 p-4"><p className="flex items-center gap-2 text-sm font-bold text-amber-300"><Target size={18}/> Road to 100 Fulfilled Jobs</p><p className="mt-3 text-3xl font-black">{data.fulfilment.verifiedCompletions} <span className="text-base text-zinc-400">/ {data.fulfilment.target}</span></p><progress className="mt-3 h-3 w-full accent-amber-400" max={data.fulfilment.target} value={Math.min(data.fulfilment.verifiedCompletions,data.fulfilment.target)} aria-label="Verified fulfilled job progress"/><p className="mt-2 text-sm text-zinc-300">{Math.max(0,data.fulfilment.target-data.fulfilment.verifiedCompletions)} remaining · {data.fulfilment.recordedCompletions} recorded completions · {data.fulfilment.recordedCompletions-data.fulfilment.classifiedCompletions} unclassified</p><a href="#command-register" className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-amber-300 underline">Review project outcomes →</a><p className="text-xs text-zinc-400">Only administrator-verified genuine projects currently marked completed count towards this target.</p></article>
      </div>
      <div><h3 className="flex items-center gap-2 text-lg font-bold"><Activity size={19}/> Marketplace activity</h3><p className="mt-1 text-sm text-zinc-400">Today and previous six calendar days (SAST), by event timestamp unless noted.</p></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([['Projects submitted',data.activity.submitted],['Invitations created',data.activity.invited],['Confirmed deliveries',data.activity.delivered],['Response records created',data.activity.responses],['Provider selections',data.activity.selections],['Failed invitations created in period',data.activity.failed],['Currently matching / responses received',data.activity.open]] as const).map(([label,value])=><article key={label} className="min-w-0 rounded-xl border border-white/10 bg-zinc-950 p-3"><p className="break-words text-xs leading-5 text-zinc-300">{label}</p><p className="mt-2 text-2xl font-black text-amber-300">{value}</p></article>)}
      </div>
      <p className="text-xs leading-5 text-zinc-400">Activity counts are not a conversion funnel: events may belong to earlier projects, and invitations and replies are individual records. Test activity may be included. Use Customer Outcomes for project-level conversion and WhatsApp Health for delivery diagnostics. Last checked {new Date(data.checkedAt).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'})} SAST.</p>
    </>}
    <div id="command-interventions" className="scroll-mt-36"><MarketplaceInterventionPanel /></div>
    <div id="command-providers" className="scroll-mt-36"><ProviderEngagementPanel /></div>
    <div id="command-commercial" className="scroll-mt-36"><CommercialIntelligencePanel /></div>
    <div id="command-growth" className="scroll-mt-36"><AcquisitionPanel /></div>
    <div id="command-register" className="scroll-mt-36"><ProjectRegisterPanel onChanged={()=>setRevision(v=>v+1)} /></div>
  </section>;
}
