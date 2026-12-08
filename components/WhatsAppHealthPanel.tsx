'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, ShieldCheck, MessageCircle, AlertTriangle } from 'lucide-react';

type Health = {
  checkedAt: string; auth: { status: string; code: string | null }; since: string; recoveryBaseline: string;
  testConfigured: boolean; autoSend: boolean; total: number; accepted: number; delivered: number; failed: number;
  lastDelivery: string | null; lastTestDelivery: string | null;
  lastFailure: { error_code: string | null; updated_at: string } | null;
  lastTest: { status: string; error_code: string | null; created_at: string; updated_at: string } | null;
};
function stamp(value?: string | null) {
  return value ? new Date(value).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' }) + ' SAST' : 'No record';
}
function issue(code?: string | null) {
  if (code === '190' || code === '401') return 'Authentication failure';
  if (code === '131042') return 'WhatsApp billing / eligibility issue';
  if (code === '131026') return 'Message undeliverable';
  return code ? 'Meta error ' + code : 'Delivery failure';
}
export function WhatsAppHealthPanel() {
  const [data, setData] = useState<Health | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/admin/whatsapp/health', { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Health check failed.');
      setData(payload);
    } catch (e) { setData(null); setError(e instanceof Error ? e.message : 'Health check failed.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  async function sendTest() {
    if (sending || !data?.testConfigured || !window.confirm('Send one controlled WhatsApp template to the configured test recipient? No real provider will be invited.')) return;
    setSending(true); setNotice('');
    try {
      const response = await fetch('/api/admin/whatsapp/test', {
        method: 'POST', headers: { 'x-scp-controlled-test': '1', 'Content-Type': 'application/json' }, body: '{}',
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.delivery ? issue(payload.delivery.errorCode) : payload.error || 'Test failed.');
      setNotice('Meta accepted the test message. Confirm receipt on the test phone and refresh for the delivery receipt.');
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Test failed.'); }
    finally { setSending(false); await refresh(); }
  }
  const authenticated = data?.auth.status === 'authenticated';
  const rate = data?.total ? Math.round(100 * data.delivered / data.total) + '%' : '—';
  return (
    <section className="space-y-4 rounded-2xl border border-white/10 bg-zinc-900 p-4 text-white sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300"><Activity size={16} /> Operations health</p>
          <h2 className="mt-2 text-2xl font-black">WhatsApp Health</h2>
          <p className="mt-1 text-sm text-zinc-300">Check the live connection and verify message delivery without creating a project.</p></div>
        <button type="button" disabled={loading || sending} onClick={() => void refresh()} className="flex min-h-12 items-center gap-2 rounded-xl border border-zinc-600 px-4 text-sm font-bold disabled:opacity-50"><RefreshCw size={16} /> {loading ? 'Checking…' : 'Refresh health'}</button>
      </header>
      {error && <p role="alert" className="rounded-xl border border-red-400/40 bg-red-950 p-3 text-sm text-red-100">{error}</p>}
      {data && <>
        <div className={`rounded-xl border p-4 ${authenticated ? 'border-emerald-500/50 bg-emerald-950' : 'border-amber-500/50 bg-amber-950'}`}>
          <p className="flex items-center gap-2 font-bold">{authenticated ? <ShieldCheck size={20} /> : <AlertTriangle size={20} />} {authenticated ? 'Meta authentication verified' : data.auth.status === 'authentication_failed' ? 'Authentication failed' : 'Authentication not verified'}</p>
          <p className="mt-1 text-sm text-zinc-200">{authenticated ? 'Live phone-number API check succeeded. This alone does not prove message delivery.' : data.auth.code ? issue(data.auth.code) : 'Configuration or connection requires attention.'}</p>
          <p className="mt-2 text-xs text-zinc-300">Last check: {stamp(data.checkedAt)} · Auto-send {data.autoSend ? 'on' : 'off'}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([['Invitations', data.total], ['Meta accepted', data.accepted], ['Delivered', data.delivered], ['Failed', data.failed], ['Delivery rate', rate]] as const).map(([label,value]) => <div key={label} className="rounded-xl border border-white/10 bg-zinc-950 p-3"><p className="text-xs text-zinc-300">{label}</p><p className="mt-1 text-2xl font-black text-amber-300">{value}</p></div>)}
        </div>
        <p className="text-xs text-zinc-300">Reporting from {stamp(data.since)} (up to 7 days). Recovery baseline: {stamp(data.recoveryBaseline)}. Earlier failures remain in the audit history. Delivery rate = confirmed deliveries / recorded invitations. Accepted and failed can overlap; delivery receipts can arrive later.</p>
        <div className="space-y-2 rounded-xl border border-white/10 bg-zinc-950 p-4 text-sm">
          <p><strong>Last provider delivery:</strong> {stamp(data.lastDelivery)}</p>
          <p><strong>Last confirmed test receipt:</strong> {stamp(data.lastTestDelivery)}</p>
          <p><strong>Last test:</strong> {data.lastTest ? data.lastTest.status.toUpperCase() + ' · ' + stamp(data.lastTest.updated_at) : 'Not yet recorded'}</p>
          {data.lastTest?.error_code && <p className="text-red-300">{issue(data.lastTest.error_code)}</p>}
          {data.lastFailure && <p className="text-amber-200"><strong>Most recent historical invitation failure:</strong> {issue(data.lastFailure.error_code)} · {stamp(data.lastFailure.updated_at)}</p>}
        </div>
        <button type="button" disabled={sending || loading || !data.testConfigured} onClick={() => void sendTest()} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 font-black text-black disabled:opacity-50"><MessageCircle size={20} /> {sending ? 'Sending test…' : 'Test WhatsApp Connection'}</button>
        <p className="text-xs text-zinc-300">{data.testConfigured ? 'One controlled template to the configured test recipient. Existing rate limit: one test per 24 hours per requester IP. No customer projects or provider invitations are created.' : 'Test recipient or provider template is not configured.'}</p>
      </>}
      {notice && <p role="status" className="rounded-xl border border-amber-400/40 bg-zinc-950 p-3 text-sm text-amber-200">{notice}</p>}
    </section>
  );
}
