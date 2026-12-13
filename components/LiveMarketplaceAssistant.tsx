'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Mic, Square } from 'lucide-react';
import Link from 'next/link';
import type { FunctionCall, LiveServerMessage } from '@google/genai';
import { assistantActions, type AssistantEvent, type AssistantToolResult } from '@/services/marketplaceAssistant';
import styles from './HomeImprovementAssistant.module.css';

type Caption = { role: 'You' | 'Assistant'; text: string };
type Call = {
  controller: AbortController;
  context: AudioContext;
  socket?: WebSocket;
  stream?: MediaStream;
  timer?: number;
  ready: boolean;
  playback: Set<AudioBufferSourceNode>;
  nextAudioTime: number;
  partial: Partial<Record<Caption['role'], string>>;
  tools: Map<string, AbortController>;
};

const socketUrl = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';

function clearPlayback(call: Call) {
  for (const source of call.playback) source.stop();
  call.playback.clear();
  call.nextAudioTime = 0;
}

function dispose(call: Call) {
  call.ready = false;
  call.controller.abort();
  for (const controller of call.tools.values()) controller.abort();
  window.clearTimeout(call.timer);
  call.stream?.getTracks().forEach(track => track.stop());
  call.socket?.close();
  clearPlayback(call);
  void call.context.close().catch(() => {});
}

function send(call: Call, message: object) {
  if (call.socket?.readyState === WebSocket.OPEN) call.socket.send(JSON.stringify(message));
}

function playAudio(call: Call, data: string, mimeType: string) {
  if (!mimeType.startsWith('audio/pcm') || call.context.state !== 'running') return;
  const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
  const pcm = new DataView(bytes.buffer);
  const samples = Math.floor(bytes.length / 2);
  if (!samples) return;

  const rate = Number(mimeType.match(/rate=(\d+)/)?.[1] || 24000);
  const buffer = call.context.createBuffer(1, samples, rate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < samples; i++) channel[i] = pcm.getInt16(i * 2, true) / 32768;

  const source = call.context.createBufferSource();
  source.buffer = buffer;
  source.connect(call.context.destination);
  source.onended = () => {
    call.playback.delete(source);
    source.disconnect();
  };
  const start = Math.max(call.context.currentTime + 0.025, call.nextAudioTime);
  source.start(start);
  call.nextAudioTime = start + buffer.duration;
  call.playback.add(source);
}

async function executeTool(call: Call, request: FunctionCall) {
  if (!request.name || !request.id || call.tools.has(request.id)) return null;
  const controller = new AbortController();
  call.tools.set(request.id, controller);
  let result: Record<string, unknown>;

  try {
    const response = await fetch('/api/assistant/live/tool', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: request.name, args: request.args }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(35_000)]),
    });
    result = await response.json();
  } catch {
    result = { error: 'The intake tool is temporarily unavailable.' };
  } finally {
    call.tools.delete(request.id);
  }
  return controller.signal.aborted ? null : { id: request.id, name: request.name, response: result };
}

const currency = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });

export function LiveMarketplaceAssistant({ allowVoice, initialPrompt }: { allowVoice: boolean; initialPrompt: string }) {
  const current = useRef<Call | null>(null);
  const scrollArea = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'live'>('idle');
  const [status, setStatus] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [history, setHistory] = useState<Caption[]>([]);
  const [partial, setPartial] = useState<Call['partial']>({});
  const [draft, setDraft] = useState(initialPrompt);
  const [tools, setTools] = useState<AssistantToolResult | null>(null);
  const [answer, setAnswer] = useState('');
  const [sending, setSending] = useState(false);
  const pendingChat = useRef<AbortController | null>(null);

  function showTools(result: AssistantToolResult) {
    if (!result.actions?.length) return;
    setTools(previous => ({
      ...result,
      estimate: result.estimate ?? (result.actions?.includes('join') ? undefined : previous?.estimate),
      actions: result.actions,
    }));
  }

  useEffect(() => () => {
    pendingChat.current?.abort();
    if (current.current) dispose(current.current);
    current.current = null;
  }, []);

  useEffect(() => {
    if (scrollArea.current) scrollArea.current.scrollTop = scrollArea.current.scrollHeight;
  }, [history, partial, answer, tools]);

  function completeCaption(call: Call, role: Caption['role']) {
    const text = call.partial[role]?.trim();
    delete call.partial[role];
    if (text) setHistory(previous => [...previous, { role, text }]);
    setPartial({ ...call.partial });
  }

  function stop(message: string) {
    const call = current.current;
    current.current = null;
    if (call) {
      completeCaption(call, 'You');
      completeCaption(call, 'Assistant');
      dispose(call);
    }
    setPhase('idle');
    setStatus(message);
  }

  async function start() {
    if (current.current || pendingChat.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
      setStatus('Your browser cannot start live audio. Use the guided assistant below.');
      return;
    }

    const context = new AudioContext();
    const call: Call = {
      context, controller: new AbortController(), ready: false, playback: new Set(),
      nextAudioTime: 0, partial: {}, tools: new Map(),
    };
    current.current = call;
    setPhase('starting');
    setStatus('Connecting…');
    setNeedsSignIn(false);
    setPartial({});

    try {
      await context.resume();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      if (current.current !== call) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      call.stream = stream;
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          if (current.current === call) stop('Microphone access ended. You can restart or use the guided assistant.');
        };
      }

      await context.audioWorklet.addModule('/live-assistant-microphone.js');
      if (current.current !== call) return;
      const response = await fetch('/api/assistant/live/session', {
        method: 'POST',
        signal: call.controller.signal,
      });
      const session = await response.json();
      if (current.current !== call) return;
      if (!response.ok) {
        setNeedsSignIn(response.status === 401);
        stop(session.error || 'Live voice is unavailable. Use the guided assistant below.');
        return;
      }

      const link = new URL(socketUrl);
      link.searchParams.set('access_token', session.token);
      const socket = new WebSocket(link);
      call.socket = socket;
      socket.binaryType = 'arraybuffer';
      call.timer = window.setTimeout(() => {
        if (current.current === call) stop('Live voice could not connect. Please try again.');
      }, 12_000);
      socket.onopen = () => send(call, { setup: { model: session.model } });
      socket.onerror = socket.onclose = () => {
        if (current.current === call) stop('The connection closed. You can restart or use the guided assistant.');
      };

      socket.onmessage = event => {
        if (current.current !== call) return;
        try {
          const raw = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data);
          const message = JSON.parse(raw) as LiveServerMessage;
          if (message.setupComplete && !call.ready) {
            window.clearTimeout(call.timer);
            call.timer = window.setTimeout(() => {
              if (current.current === call) stop('This preview session has ended. Start a new conversation or continue below.');
            }, Math.max(0, session.expiresAt - Date.now() - 500));
            const microphone = new AudioWorkletNode(context, 'live-assistant-microphone');
            const silence = context.createGain();
            silence.gain.value = 0;
            context.createMediaStreamSource(stream).connect(microphone).connect(silence).connect(context.destination);
            microphone.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
              if (!call.ready) return;
              if (socket.bufferedAmount > 65_536) {
                stop('The connection is too slow for live voice. You can use the guided assistant below.');
                return;
              }
              const audio = btoa(String.fromCharCode(...new Uint8Array(data)));
              send(call, { realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: audio } } });
            };
            call.ready = true;
            setPhase('live');
            setStatus('Microphone on');
          }

          for (const id of message.toolCallCancellation?.ids || []) call.tools.get(id)?.abort();
          const requests = message.toolCall?.functionCalls;
          if (requests?.length) {
            void Promise.all(requests.map(request => executeTool(call, request))).then(results => {
              const functionResponses = results.filter(result => result !== null);
              if (!call.ready || !functionResponses.length) return;
              for (const response of functionResponses) showTools(response.response);
              send(call, { toolResponse: { functionResponses } });
            });
          }

          const content = message.serverContent;
          if (content?.interrupted) {
            clearPlayback(call);
            completeCaption(call, 'Assistant');
          }
          for (const [role, transcription] of [
            ['You', content?.inputTranscription],
            ['Assistant', content?.outputTranscription],
          ] as const) {
            if (transcription?.text) {
              if (role === 'You' && !call.partial.You) setTools(null);
              call.partial[role] = (call.partial[role] || '') + transcription.text;
              setPartial({ ...call.partial });
            }
            if (transcription?.finished) completeCaption(call, role);
          }
          for (const part of content?.modelTurn?.parts || []) {
            if (part.inlineData?.data && part.inlineData.mimeType) {
              playAudio(call, part.inlineData.data, part.inlineData.mimeType);
            }
          }
          if (content?.turnComplete) {
            completeCaption(call, 'You');
            completeCaption(call, 'Assistant');
          }
          if (message.goAway) stop('The voice session has ended. You can continue with the guided assistant.');
        } catch {
          stop('Live voice could not continue. You can restart or use the guided assistant.');
        }
      };
    } catch (error) {
      if (current.current !== call) return;
      stop(error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'Microphone access was denied. Allow access and try again, or use the guided assistant below.'
        : 'Live voice could not start. Please try again or use the guided assistant below.');
    }
  }

  async function sendText(event: FormEvent) {
    event.preventDefault();
    const call = current.current;
    const text = draft.trim();
    if (!text || pendingChat.current || (call && !call.ready)) return;
    setDraft('');
    setTools(null);

    if (call?.ready) {
      completeCaption(call, 'You');
      completeCaption(call, 'Assistant');
      setHistory(previous => [...previous, { role: 'You', text }]);
      send(call, { realtimeInput: { text } });
      return;
    }

    const turns: Caption[] = [...history, { role: 'You', text }];
    setHistory(turns);
    setSending(true);
    setStatus('');
    const controller = new AbortController();
    pendingChat.current = controller;
    let fullReply = '';

    try {
      const response = await fetch('/api/assistant/conversation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turns: turns.slice(-12) }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) throw new Error('Unable to open conversation.');
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let remainder = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (remainder + value).split('\n');
        remainder = lines.pop() || '';
        for (const line of lines) {
          if (!line) continue;
          const update = JSON.parse(line) as AssistantEvent;
          if ('tool' in update) showTools(update.tool);
          else {
            fullReply += update.delta;
            setAnswer(fullReply);
          }
        }
      }
      if (!fullReply.trim() && !controller.signal.aborted) throw new Error('Empty reply.');
    } catch {
      if (!controller.signal.aborted) {
        setStatus('The assistant paused. Send your message again or use the guided tools below.');
        setDraft(text);
      }
    } finally {
      if (!controller.signal.aborted) {
        if (fullReply.trim()) setHistory(previous => [...previous, { role: 'Assistant', text: fullReply.trim() }]);
        setAnswer('');
        setSending(false);
      }
      pendingChat.current = null;
    }
  }

  return (
    <section className={styles.liveAssistant} aria-label="Skills Connect Pro conversation">
      <p>Tell me what you need done, or ask how to offer your services.</p>
      {status && <p role="status">{status}</p>}
      {needsSignIn && <Link href="/sign-in?next=/assistant">Sign in for live voice</Link>}
      {(history.length > 0 || partial.You || partial.Assistant || answer || tools) && (
        <div ref={scrollArea} className={styles.liveTranscript} role="region" aria-label="Conversation" tabIndex={0}>
          {history.map(({ role, text }, index) => <p key={index}><strong>{role}</strong>{text}</p>)}
          {partial.You && <p><strong>You</strong>{partial.You}</p>}
          {(partial.Assistant || answer) && <p><strong>Assistant</strong>{partial.Assistant || answer}</p>}
          {sending && !answer && <p role="status">Thinking…</p>}
          {tools?.error && <p role="status">{tools.error}</p>}
          {tools?.estimate && (
            <div className={styles.assistantResult}>
              <strong>{tools.title || 'Preliminary project estimate'}</strong>
              <p>Materials {currency.format(tools.estimate.materials)} · Tools {currency.format(tools.estimate.tools)} · Labour {tools.estimate.labourHours} hours</p>
              {tools.estimate.notes && <p>{tools.estimate.notes}</p>}
            </div>
          )}
          {tools?.actions && <div className={styles.assistantLinks}>
            {tools.actions.map(action => assistantActions[action] && (
              <Link key={action} href={assistantActions[action].href}>{assistantActions[action].label}</Link>
            ))}
          </div>}
        </div>
      )}
      <form className={styles.liveControls} onSubmit={sendText}>
        <input aria-label="Message the assistant" placeholder="What can I help with?" value={draft} maxLength={1400}
          onChange={event => setDraft(event.target.value)} />
        <button type="submit" disabled={!draft.trim() || sending || phase === 'starting'}>Send</button>
        {allowVoice && <button type="button" disabled={sending} onClick={phase === 'idle' ? start : () => stop('Microphone off')}>
          {phase === 'idle' ? <Mic size={17} aria-hidden="true" /> : <Square size={16} aria-hidden="true" />}
          {phase === 'idle' ? 'Talk live' : phase === 'starting' ? 'Cancel' : 'End voice'}
        </button>}
      </form>
    </section>
  );
}
