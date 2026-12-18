'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Image as ImageIcon, Mic, Square, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FunctionCall, LiveServerMessage } from '@google/genai';
import { assistantActions, assistantMatchPrompt, assistantName, type AssistantEvent, type AssistantToolResult } from '@/services/marketplaceAssistant';
import {assistantPersonalName} from '@/services/assistantIdentity.mjs';
import { assistantPhotoPrefix, prepareAssistantPhoto } from '@/services/assistantPhoto';
import { saveAssistantProjectDraft } from '@/services/assistantProjectDraft';
import styles from './HomeImprovementAssistant.module.css';

type Caption = { role: 'You' | 'Assistant'; text: string; photoAttached?: boolean };

type VoiceRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechWindow = {
  SpeechRecognition?: new () => VoiceRecognition;
  webkitSpeechRecognition?: new () => VoiceRecognition;
};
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

export function LiveMarketplaceAssistant({ allowVoice, initialPrompt, providerMode, embedded = false }: {
  allowVoice: boolean; initialPrompt: string; providerMode: boolean; embedded?: boolean;
}) {
  const router = useRouter();
  const current = useRef<Call | null>(null);
  const scrollArea = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'live'>('idle');
  const [status, setStatus] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [history, setHistory] = useState<Caption[]>([]);
  const [partial, setPartial] = useState<Call['partial']>({});
  const [draft, setDraft] = useState(initialPrompt);
  const [tools, setTools] = useState<AssistantToolResult | null>(null);
  const [projectDraft, setProjectDraft] = useState<AssistantToolResult['brief']>();
  const [answer, setAnswer] = useState('');
  const [sending, setSending] = useState(false);
  const pendingChat = useRef<AbortController | null>(null);
  const recognition = useRef<VoiceRecognition | null>(null);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const [listening, setListening] = useState<'off' | 'listening' | 'finishing'>('off');
  const [readReplies, setReadReplies] = useState(false);
  const readRepliesEnabled = useRef(false);
  const cameraInput = useRef<HTMLInputElement | null>(null);
  const galleryInput = useRef<HTMLInputElement | null>(null);
  const [photo, setPhoto] = useState('');
  const [preparingPhoto, setPreparingPhoto] = useState(false);

  function setReadAloud(checked: boolean) {
    if (checked && !current.current?.ready && (!window.speechSynthesis || !window.SpeechSynthesisUtterance)) {
      setStatus('This browser can’t read replies aloud.');
      return;
    }
    readRepliesEnabled.current = checked;
    setReadReplies(checked);
    if (!checked) {
      stopSpeaking();
      if (current.current) clearPlayback(current.current);
    }
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || phase !== 'idle' || pendingChat.current || recognition.current) return;
    setPreparingPhoto(true);
    setStatus('');
    try {
      setPhoto(await prepareAssistantPhoto(file));
    } catch (error) {
      setStatus(error instanceof DOMException
        ? 'This photo could not be opened. Try a JPG, PNG or WebP.'
        : error instanceof Error ? error.message : 'This photo could not be prepared.');
    } finally {
      setPreparingPhoto(false);
    }
  }

  function stopSpeaking() {
    if (!speech.current) return;
    speech.current = null;
    window.speechSynthesis.cancel();
  }

  function speak(text: string) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find(item => item.lang.toLowerCase() === 'en-za')
      || voices.find(item => item.default && /^en[-_]/i.test(item.lang))
      || voices.find(item => /^en[-_]/i.test(item.lang));
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'en-ZA';
    const finish = () => {
      if (speech.current !== utterance) return;
      speech.current = null;
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    speech.current = utterance;
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      finish();
    }
  }

  function toggleMic() {
    if (pendingChat.current || current.current || preparingPhoto || listening === 'finishing') return;
    const active = recognition.current;
    if (active) {
      setListening('finishing');
      setStatus('Finishing your message…');
      active.stop();
      return;
    }

    const browser: SpeechWindow = window as unknown as SpeechWindow;
    const Recognition = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Recognition) {
      setStatus('Voice input is unavailable in this browser. You can still type your message here.');
      return;
    }

    stopSpeaking();
    const microphone = new Recognition();
    microphone.lang = 'en-ZA';
    microphone.continuous = false;
    microphone.interimResults = false;
    recognition.current = microphone;
    let transcript = '';
    let failed = false;

    microphone.onresult = event => {
      transcript = Array.from(event.results)
        .filter(result => result.isFinal)
        .map(result => result[0]?.transcript || '').join(' ').trim();
    };
    microphone.onerror = ({ error }) => {
      if (recognition.current !== microphone) return;
      failed = true;
      setListening('finishing');
      setStatus(error === 'not-allowed' || error === 'service-not-allowed'
        ? 'Allow microphone access to speak, or type your message here.'
        : error === 'no-speech'
          ? 'I didn’t catch that. Tap the microphone and try again.'
          : 'The microphone couldn’t finish. Try again or type your message.');
    };
    microphone.onend = () => {
      if (recognition.current !== microphone) return;
      recognition.current = null;
      setListening('off');
      if (failed) return;
      if (!transcript) {
        setStatus('I didn’t catch that. Tap the microphone and try again.');
        return;
      }
      void sendMessage([draft.trim(), transcript].filter(Boolean).join(' ').slice(0, 1400));
    };

    setListening('listening');
    setStatus('Listening…');
    try {
      microphone.start();
    } catch {
      recognition.current = null;
      setListening('off');
      setStatus('The microphone couldn’t start. Try again or type your message.');
    }
  }

  function showTools(result: AssistantToolResult) {
    const { actions, brief } = result;
    if (!actions?.length) return;
    if (brief) setProjectDraft(previous => previous?.suburb && !brief.suburb &&
      previous.description === brief.description ? previous : brief);
    setTools(previous => ({
      ...result,
      estimate: result.estimate ?? (result.actions?.includes('join') ? undefined : previous?.estimate),
      matches: result.matches ?? previous?.matches,
      actions: Array.from(new Set([...(previous?.actions ?? []), ...actions])),
    }));
  }

  useEffect(() => () => {
    pendingChat.current?.abort();
    const microphone = recognition.current;
    recognition.current = null;
    microphone?.abort();
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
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
    if (current.current || pendingChat.current || recognition.current || photo || preparingPhoto) return;
    stopSpeaking();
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
            if (readRepliesEnabled.current && part.inlineData?.data && part.inlineData.mimeType) {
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

  function sendText(event: FormEvent) {
    event.preventDefault();
    void sendMessage(draft.trim());
  }

  async function sendMessage(message: string) {
    const call = current.current;
    const attachedPhoto = call ? '' : photo;
    const text = message || (attachedPhoto ? 'Please help me work out what to do about the job in this photo.' : '');
    if (!text || preparingPhoto || pendingChat.current || recognition.current || (call && !call.ready)) return;
    stopSpeaking();
    setDraft('');
    setPhoto('');
    setTools(null);

    if (call?.ready) {
      completeCaption(call, 'You');
      completeCaption(call, 'Assistant');
      setHistory(previous => [...previous, { role: 'You', text }]);
      send(call, { realtimeInput: { text } });
      return;
    }

    const turns: Caption[] = [...history, { role: 'You', text, photoAttached: Boolean(attachedPhoto) }];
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
        body: JSON.stringify({
          turns: turns.slice(-12).map(({ role, text }) => ({ role, text })),
          photo: attachedPhoto ? attachedPhoto.slice(assistantPhotoPrefix.length) : undefined,
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => null);
        if (response.status === 400 && typeof payload?.error === 'string') {
          setStatus(payload.error);
          setHistory(history);
          setDraft(message);
          setPhoto(attachedPhoto);
          return;
        }
        throw new Error('Unable to open conversation.');
      }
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
          else if ('notice' in update) {
            setStatus(update.notice);
            if (update.retryPhoto && attachedPhoto) setPhoto(attachedPhoto);
          } else {
            fullReply += update.delta;
            setAnswer(fullReply);
          }
        }
      }
      if (!fullReply.trim() && !controller.signal.aborted) throw new Error('Empty reply.');
      if (readRepliesEnabled.current && !controller.signal.aborted && fullReply.trim()) speak(fullReply.trim());
    } catch {
      if (!controller.signal.aborted) {
        setStatus('The assistant paused. Send your message again or use the guided tools below.');
        if (!fullReply.trim()) {
          setHistory(history);
          setDraft(message);
          setPhoto(attachedPhoto);
        }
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
    <section className={embedded ? `${styles.liveAssistant} ${styles.embeddedAssistant}` : styles.liveAssistant} aria-label={`${assistantName} conversation`}>
      {!embedded && <p>{providerMode ? 'Ask about your invitations, availability or how to reply.' : 'Tell me what you need done, or ask how to offer your services.'}</p>}
      {providerMode && history.length === 0 && <div className={styles.assistantLinks}>
        <button type="button" disabled={sending || phase !== 'idle' || listening !== 'off'}
          onClick={() => void sendMessage('Show my open opportunities')}>Show my open opportunities</button>
        <button type="button" disabled={sending || phase !== 'idle' || listening !== 'off'}
          onClick={() => void sendMessage('Check my availability')}>Check my availability</button>
      </div>}
      {status && <p role="status">{status}</p>}
      {needsSignIn && <Link href="/sign-in?next=/assistant">Sign in for live voice</Link>}
      {(history.length > 0 || partial.You || partial.Assistant || answer || tools) && (
        <div ref={scrollArea} className={styles.liveTranscript} role="region" aria-label="Conversation" tabIndex={0}>
          {history.map(({ role, text, photoAttached }, index) => (
            <p key={index}><strong>{role==='Assistant'?assistantPersonalName:role}</strong>{photoAttached && <span className={styles.assistantPhotoLabel}>Photo attached</span>}{text}</p>
          ))}
          {partial.You && <p><strong>You</strong>{partial.You}</p>}
          {(partial.Assistant || answer) && <p><strong>{assistantPersonalName}</strong>{partial.Assistant || answer}</p>}
          {sending && !answer && <p role="status">Thinking…</p>}
          {tools?.error && <p role="status">{tools.error}</p>}
          {tools?.estimate && (
            <div className={styles.assistantResult}>
              <strong>{tools.title || 'Preliminary project estimate'}</strong>
              <p>Materials {currency.format(tools.estimate.materials)} · Tools {currency.format(tools.estimate.tools)} · Labour {tools.estimate.labourHours} hours</p>
              {tools.estimate.notes && <p>{tools.estimate.notes}</p>}
            </div>
          )}
          {tools?.matches && <div className={styles.assistantResult}>
            <strong>Possible local providers</strong>
            {tools.matches.length ? tools.matches.map(provider => (
              <p key={provider.providerId}>
                <Link href={`/provider/${provider.providerId}`}>{provider.name}</Link>
                {' · '}{provider.category}{provider.verified && ' · Verified'}
              </p>
            )) : <p>No eligible public matches found for this trade and area. You can still review a request or browse the directory.</p>}
          </div>}
          {Boolean(tools?.opportunities?.length) && <div className={styles.assistantResult}>
            <strong>Open invitations</strong>
            {tools?.opportunities?.map(opportunity => (
              <p key={opportunity.id}><Link href={`/artisan-business/opportunity/${encodeURIComponent(opportunity.id)}#provider-reply`}>{opportunity.title}</Link>
                {opportunity.deadline && ` · Reply by ${new Date(opportunity.deadline).toLocaleString('en-ZA', {
                  timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short',
                })}`}
              </p>
            ))}
          </div>}
          {Boolean(tools?.projects?.length) && <div className={styles.assistantResult}>
            <strong>Recent project updates</strong>
            {tools?.projects?.map(project => (
              <p key={project.id}><Link href={`/my-projects/${encodeURIComponent(project.id)}/dashboard`} prefetch={false}>{project.title}</Link> · {project.status}</p>
            ))}
          </div>}
          {tools?.actions && <div className={styles.assistantLinks}>
            {tools.actions.map(action => action === 'photo' && phase === 'idle' ? (
              <button key={action} type="button" disabled={sending || preparingPhoto || listening !== 'off'}
                onClick={() => galleryInput.current?.click()}>{assistantActions.photo.label}</button>
            ) : action === 'request' && projectDraft ? (
              <button key={action} type="button" disabled={sending} onClick={() => {
                if (saveAssistantProjectDraft(projectDraft)) router.push('/get-help?mode=assistant');
                else setStatus('This browser couldn’t transfer your draft. Copy the work description and open the guided request below.');
              }}>{assistantActions.request.label}</button>
            ) : action === 'match' && phase === 'idle' ? (
              <button key={action} type="button" disabled={sending || preparingPhoto || listening !== 'off' || Boolean(photo)}
                onClick={() => void sendMessage(assistantMatchPrompt)}>{assistantActions.match.label}</button>
            ) : assistantActions[action] && (
              <Link key={action} href={assistantActions[action].href}>{assistantActions[action].label}</Link>
            ))}
          </div>}
        </div>
      )}
      <input ref={cameraInput} type="file" hidden accept="image/*" capture="environment" onChange={choosePhoto} />
      <input ref={galleryInput} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
      {photo && <div className={styles.assistantAttachment}>
        <Image src={photo} alt="Project photo ready to send" width={52} height={52} unoptimized />
        <p>Sending shares this photo with Google’s AI for analysis. To share a photo with providers, attach it separately to your project request.</p>
        <button type="button" aria-label="Remove photo" disabled={preparingPhoto || listening !== 'off'} onClick={() => setPhoto('')}>
          <X size={17} aria-hidden="true" />
        </button>
      </div>}
      {preparingPhoto && <p role="status">Preparing photo…</p>}
      <form className={styles.liveControls} onSubmit={sendText}>
        <input aria-label="Message Thabo" placeholder="Type or speak to Thabo" value={draft} maxLength={1400}
          readOnly={listening !== 'off'} onChange={event => setDraft(event.target.value)} />
        <button type="submit" disabled={(!draft.trim() && !photo) || preparingPhoto || sending || phase === 'starting' || listening !== 'off'}>Send</button>
        {phase === 'idle' && <button type="button" className={styles.assistantInputAction} onClick={() => cameraInput.current?.click()}
          disabled={sending || preparingPhoto || listening !== 'off'} aria-label="Take a photo" title="Take a photo">
          <Camera size={19} aria-hidden="true" />
        </button>}
        {phase === 'idle' && <button type="button" className={styles.assistantInputAction} onClick={() => galleryInput.current?.click()}
          disabled={sending || preparingPhoto || listening !== 'off'} aria-label="Choose a photo" title="Choose a photo">
          <ImageIcon size={19} aria-hidden="true" />
        </button>}
        {phase === 'idle' && <button type="button" className={styles.assistantInputAction} onClick={toggleMic}
          disabled={sending || preparingPhoto || listening === 'finishing'}
          aria-label={listening === 'off' ? 'Speak a message' : 'Finish speaking'}
          aria-pressed={listening !== 'off'}
          title={listening === 'off' ? 'Speak a message' : 'Finish speaking'}>
          {listening === 'off' ? <Mic size={19} aria-hidden="true" /> : <Square size={17} aria-hidden="true" />}
        </button>}
      </form>
      <div className={styles.assistantVoiceOptions}>
        <label className={styles.assistantReadAloud}>
          <input type="checkbox" checked={readReplies} onChange={event => setReadAloud(event.target.checked)} />
          Read replies aloud
        </label>
        {allowVoice && <button type="button" disabled={sending || Boolean(photo) || preparingPhoto || listening !== 'off'}
          onClick={phase === 'idle' ? start : () => stop('Microphone off')}>
          {phase === 'idle' ? 'Talk live' : phase === 'starting' ? 'Cancel connection' : 'End live voice'}
        </button>}
      </div>
      <p className={styles.assistantPrivacy}>Keep private contact details out of chat. <Link href="/privacy-policy">Privacy notice</Link></p>
    </section>
  );
}
