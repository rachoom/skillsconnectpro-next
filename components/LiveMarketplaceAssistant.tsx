'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Image as ImageIcon, Mic, Square, X, Maximize2, Minimize2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import Link from 'next/link';
import {PlanRecoveryLinks} from '@/components/PlanRecoveryLinks';
import { useRouter } from 'next/navigation';
import type { FunctionCall, LiveServerMessage } from '@google/genai';
import { assistantActions, assistantMatchPrompt, assistantName, type AssistantEvent, type AssistantToolResult } from '@/services/marketplaceAssistant';
import {assistantPersonalName} from '@/services/assistantIdentity.mjs';
import {matchAssistantNavigation} from '@/services/assistantNavigation.mjs';
import { assistantPhotoPrefix, prepareAssistantPhoto } from '@/services/assistantPhoto';
import { saveAssistantProjectDraft } from '@/services/assistantProjectDraft';
import { maxVoiceBytes, maxVoiceSeconds, maxSpeechCharacters } from '@/services/assistantAudio.mjs';
import { readAssistantLanguage, type AssistantLanguage } from '@/services/assistantLanguage.mjs';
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

type Recording = { context: AudioContext; stream?: MediaStream; node?: AudioWorkletNode; chunks: Uint8Array[]; bytes: number; timer?: number; };

function disposeRecording(recording: Recording) {
  window.clearTimeout(recording.timer);
  if (recording.node) recording.node.port.onmessage = null;
  recording.stream?.getTracks().forEach(track => track.stop());
  void recording.context.close().catch(() => {});
}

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
  const [recovery,setRecovery] = useState<unknown>(null);
  const [voiceRecovery,setVoiceRecovery] = useState<unknown>(null);
  const audienceQuery = providerMode ? '?audience=providers' : '';
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [history, setHistory] = useState<Caption[]>([]);
  const [partial, setPartial] = useState<Call['partial']>({});
  const [draft, setDraft] = useState(initialPrompt);
  const [speechReview, setSpeechReview] = useState(false);
  const messageInput = useRef<HTMLInputElement | null>(null);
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
  const [language, setLanguage] = useState<AssistantLanguage>('auto');
  const [expanded, setExpanded] = useState(false);
  const expandedOnce = useRef(false);
  const expandButton = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  const recording = useRef<Recording | null>(null);
  const transcription = useRef<AbortController | null>(null);
  const speechRequest = useRef<AbortController | null>(null);
  const audioUrlRef = useRef('');
  const audioTextRef = useRef('');
  const [audioUrl, setAudioUrl] = useState('');
  const audioPlayer = useRef<HTMLAudioElement | null>(null);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const lastReply = history.at(-1)?.role === 'Assistant' ? history.at(-1)?.text : undefined;
  const [cloudSuggested, setCloudSuggested] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    expandButton.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setExpanded(false);
      if (event.key === 'Tab') {
        const elements = [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled):not([hidden]), select:not(:disabled), audio[controls], [tabindex="0"]') ?? [])].filter(el => el.getClientRects().length);
        const first = elements[0], last = elements.at(-1);
        if (first && last && event.shiftKey && (document.activeElement === first || !panel.current?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
        else if (first && last && !event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', onKey); if (previousFocus?.isConnected) previousFocus.focus(); else expandButton.current?.focus(); };
  }, [expanded]);

  function setReadAloud(checked: boolean) {
    readRepliesEnabled.current = checked;
    setReadReplies(checked);
    if (!checked) {
      stopSpeaking(false);
      if (current.current) clearPlayback(current.current);
    } else if (lastReply && !pendingChat.current && !current.current && listening === 'off') {
      void speak(lastReply);
    } else {
      setVoiceStatus('Thabo will read your next reply aloud.');
    }
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || phase !== 'idle' || pendingChat.current || recognition.current) return;
    setPreparingPhoto(true);
    setStatus(''); setRecovery(null);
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

  function stopSpeaking(clearClip = true) {
    speechRequest.current?.abort();
    speechRequest.current = null;
    audioPlayer.current?.pause();
    if (clearClip) {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = '';
      audioTextRef.current = '';
      setAudioUrl('');
    }
    setVoiceLoading(false);
    setVoicePlaying(false);
    setVoiceStatus(''); setVoiceRecovery(null);
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis?.cancel();
    }
  }

  function speakWithDevice(text: string) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance || (language !== 'auto' && language !== 'en-ZA')) return false;
    const voices = window.speechSynthesis.getVoices();
    // Web Speech does not expose voice gender. Only use clearly identified
    // male English voices as an optional fallback, not a random default.
    const voice = voices.find(item => /^en[-_]/i.test(item.lang) && /\b(male|david|daniel|mark|george|james|guy|ryan)\b/i.test(item.name));
    if (!voice) return false;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = .95;
    speech.current = utterance;
    utterance.onstart = () => { if (speech.current === utterance) { setVoicePlaying(true); setVoiceStatus('Reading with a compatible device voice.'); } };
    utterance.onend = () => { if (speech.current === utterance) { speech.current = null; setVoicePlaying(false); setVoiceStatus('Reply finished.'); } };
    utterance.onerror = () => { if (speech.current === utterance) { speech.current = null; setVoicePlaying(false); setVoiceStatus('Device voice could not play. You can still read the reply.'); } };
    try { window.speechSynthesis.speak(utterance); return true; } catch { speech.current = null; return false; }
  }

  async function playReadyAudio() {
    const player = audioPlayer.current;
    if (!player || !audioUrlRef.current) return;
    try {
      player.muted = false;
      if (player.ended) player.currentTime = 0;
      await player.play();
    } catch {
      if (audioPlayer.current === player && audioUrlRef.current && !player.error) {
        setVoicePlaying(false);
        setVoiceStatus('Audio is ready. Tap Play reply if your browser blocked automatic playback.');
      }
    }
  }

  // Run after React has mounted the audio element with the downloaded URL.
  // The manual button calls play() directly within a user gesture on mobile.
  useEffect(() => {
    if (audioUrl) void playReadyAudio();
  }, [audioUrl]);

  async function speak(text: string) {
    if (speechRequest.current) return;
    if (audioUrlRef.current && audioTextRef.current === text) {
      await playReadyAudio();
      return;
    }
    stopSpeaking();
    const controller = new AbortController();
    speechRequest.current = controller;
    setVoiceLoading(true);
    setVoiceStatus('Preparing Thabo’s voice…');
    const excerpt = text.length > maxSpeechCharacters ? text.slice(0, maxSpeechCharacters).replace(/\s+\S*$/, '') : text;
    try {
      const response = await fetch('/api/assistant/voice'+audienceQuery, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'speak', text: excerpt, language }),
        signal: controller.signal,
      });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/wav')) {
        if (response.status === 429) {
          const payload = await response.json().catch(() => null);
          if (!controller.signal.aborted) setVoiceRecovery(payload);
          throw new Error(payload?.error || 'Voice is temporarily limited. You can still read the reply.');
        }
        throw new Error('Thabo’s AI voice is unavailable right now. Tap Play reply to try again.');
      }
      const blob = await response.blob();
      if (controller.signal.aborted || speechRequest.current !== controller) return;
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      audioTextRef.current = text;
      setAudioUrl(url);
      setVoiceStatus(text.length > maxSpeechCharacters ? 'The first part is ready to play. Read the full reply in the conversation.' : 'Audio is ready.');
    } catch (error) {
      if (!controller.signal.aborted && speechRequest.current === controller) {
        const fallback = language === 'en-ZA' && speakWithDevice(excerpt);
        setVoiceStatus((error instanceof Error ? error.message : 'Thabo’s AI voice is unavailable right now.') + (fallback ? ' Using a compatible device voice instead.' : ''));
      }
    } finally {
      if (speechRequest.current === controller) { speechRequest.current = null; setVoiceLoading(false); }
    }
  }

  function reviewTranscript(transcript: string) {
    // Speech recognition can mishear organisation names and dates.
    // Never pass this text to an action or conversation until the user taps Send.
    const text = transcript.trim().slice(0, 1400);
    if (!text) { setStatus('No speech was captured. Try again or type your instruction.'); return; }
    setDraft(text);
    setSpeechReview(true);
    setStatus('Speech captured. Correct any words below, then tap Send. Nothing has been sent.');
  }

  async function finishCloudRecording() {
    const call = recording.current;
    if (!call) return;
    recording.current = null;
    disposeRecording(call);
    if (!call.bytes) { setListening('off'); setStatus('No audio was captured. Check microphone access and try again.'); return; }
    setListening('finishing');
    setStatus('Transcribing your recording…'); setRecovery(null);
    const bytes = new Uint8Array(call.bytes);
    let offset = 0;
    for (const chunk of call.chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    let binary = '';
    for (let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
    const controller = new AbortController();
    transcription.current = controller;
    try {
      const response = await fetch('/api/assistant/voice'+audienceQuery, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode:'transcribe', audio:btoa(binary), language }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) { if (!controller.signal.aborted) setRecovery(result); throw new Error(typeof result.error === 'string' ? result.error : 'AI transcription unavailable.'); }
      if (typeof result.transcript !== 'string' || !result.transcript.trim()) throw new Error('I didn’t catch that. Try a shorter recording.');
      if (controller.signal.aborted) return;
      reviewTranscript(result.transcript);
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : 'AI transcription failed. Try again or type your message.');
    } finally {
      if (transcription.current === controller) { transcription.current = null; setListening('off'); }
    }
  }

  async function startCloudRecording() {
    if (recording.current || recognition.current || transcription.current || pendingChat.current || current.current || preparingPhoto) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
      setStatus('This browser cannot record audio. Use a supported secure browser or type your message.');
      return;
    }
    stopSpeaking();
    const call: Recording = { context: new AudioContext(), chunks: [], bytes: 0 };
    recording.current = call;
    setListening('listening');
    setStatus('Requesting microphone access…');
    try {
      await call.context.resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio:{ channelCount:1, echoCancellation:true, noiseSuppression:true } });
      if (recording.current !== call) { stream.getTracks().forEach(track => track.stop()); return; }
      call.stream = stream;
      for (const track of stream.getAudioTracks()) track.onended = () => { if (recording.current === call) void finishCloudRecording(); };
      await call.context.audioWorklet.addModule('/live-assistant-microphone.js');
      if (recording.current !== call) return;
      const node = new AudioWorkletNode(call.context, 'live-assistant-microphone');
      call.node = node;
      const silence = call.context.createGain();
      silence.gain.value = 0;
      node.port.onmessage = ({data}: MessageEvent<ArrayBuffer>) => {
        if (recording.current !== call) return;
        const chunk = new Uint8Array(data);
        if (call.bytes + chunk.length > maxVoiceBytes) { void finishCloudRecording(); return; }
        call.chunks.push(chunk); call.bytes += chunk.length;
      };
      call.context.createMediaStreamSource(stream).connect(node).connect(silence).connect(call.context.destination);
      call.timer = window.setTimeout(() => void finishCloudRecording(), maxVoiceSeconds * 1000);
      setStatus('Recording for AI transcription (up to 25 seconds). Tap Stop to finish.');
    } catch (error) {
      if (recording.current !== call) return;
      recording.current = null; disposeRecording(call); setListening('off');
      setStatus(error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'Microphone permission was denied. Allow it in your browser settings or type your message.'
        : 'Recording could not start. Check microphone access or type your message.');
    }
  }

  function toggleMic() {
    if (pendingChat.current || current.current || preparingPhoto || listening === 'finishing') return;
    if (recording.current) { void finishCloudRecording(); return; }
    const active = recognition.current;
    if (active) {
      setListening('finishing');
      setStatus('Finishing your message…');
      active.stop();
      return;
    }

    const browser: SpeechWindow = window as unknown as SpeechWindow;
    const Recognition = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Recognition || language === 'zu-ZA' || language === 'st-ZA' || cloudSuggested) {
      void startCloudRecording(); return;
    }

    stopSpeaking();
    const microphone = new Recognition();
    microphone.lang = language === 'auto' ? 'en-ZA' : language;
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
      setCloudSuggested(true);
      setListening('finishing');
      setStatus(error === 'not-allowed' || error === 'service-not-allowed'
        ? 'Allow microphone access to speak, or type your message here.'
        : error === 'no-speech'
          ? 'Device speech recognition did not catch that. Tap the microphone again to try AI recording.'
          : 'Device speech recognition failed. Tap the microphone again to try AI recording.');
    };
    microphone.onend = () => {
      if (recognition.current !== microphone) return;
      recognition.current = null;
      setListening('off');
      if (failed) return;
      if (!transcript) {
        setCloudSuggested(true);
        setStatus('Device speech recognition did not catch that. Tap the microphone again to try AI recording.');
        return;
      }
      reviewTranscript(transcript);
    };

    setListening('listening');
    setStatus('Listening…');
    try {
      microphone.start();
    } catch {
      recognition.current = null;
      setListening('off');
      setCloudSuggested(true);
      setStatus('Device speech recognition could not start. Tap the microphone again to try AI recording.');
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
    transcription.current?.abort();
    speechRequest.current?.abort();
    if (recording.current) { disposeRecording(recording.current); recording.current = null; }
    audioPlayer.current?.pause();
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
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
  }, [history, partial, answer, tools, expanded]);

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
    if (current.current || pendingChat.current || recognition.current || recording.current || transcription.current || photo || preparingPhoto) return;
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
    setStatus('Connecting…'); setRecovery(null);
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
      const response = await fetch('/api/assistant/live/session'+audienceQuery, {
        method: 'POST',
        signal: call.controller.signal,
      });
      const session = await response.json();
      if (current.current !== call) return;
      if (!response.ok) {
        setNeedsSignIn(response.status === 401); setRecovery(session);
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
    if (!text || preparingPhoto || pendingChat.current || recognition.current || recording.current || transcription.current || (call && !call.ready)) return;
    setSpeechReview(false);
    const navigation = !attachedPhoto ? matchAssistantNavigation(text, history) : null;
    if (navigation) {
      stopSpeaking();
      setDraft('');
      setStatus('Opening ' + navigation.label + '…');
      router.push(navigation.href);
      return;
    }
    if (!expandedOnce.current && window.matchMedia('(max-width: 640px)').matches) { expandedOnce.current = true; setExpanded(true); }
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
    setStatus(''); setRecovery(null);
    const controller = new AbortController();
    pendingChat.current = controller;
    let fullReply = '';
    let liveAiPaused = false;

    try {
      const response = await fetch('/api/assistant/conversation'+audienceQuery, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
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
            setStatus(update.notice); setRecovery(update.recovery ?? null);
            if (update.recovery) liveAiPaused = true;
            if (update.retryPhoto && attachedPhoto) setPhoto(attachedPhoto);
          } else {
            fullReply += update.delta;
            setAnswer(fullReply);
          }
        }
      }
      if (!fullReply.trim() && !controller.signal.aborted) throw new Error('Empty reply.');
      if (!liveAiPaused && readRepliesEnabled.current && !controller.signal.aborted && fullReply.trim()) void speak(fullReply.trim());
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

  const content = (
    <section ref={panel} role={expanded ? 'dialog' : undefined} aria-modal={expanded || undefined} className={expanded ? `${styles.liveAssistant} ${styles.expandedAssistant}` : embedded ? `${styles.liveAssistant} ${styles.embeddedAssistant}` : styles.liveAssistant} aria-label={`${assistantName} conversation`}>
      <div className={styles.assistantToolbar}>
        <label>Language <select value={language} disabled={sending || listening !== 'off' || phase !== 'idle'} onChange={event => { setLanguage(readAssistantLanguage(event.target.value)); setCloudSuggested(false); }}>
          <option value="auto">Auto · multilingual</option><option value="en-ZA">English</option><option value="zu-ZA">isiZulu</option><option value="st-ZA">Sesotho</option>
        </select></label>
        <button ref={expandButton} type="button" onClick={() => { expandedOnce.current = true; setExpanded(value => !value); }} aria-label={expanded ? 'Exit full screen' : 'Expand conversation'}>
          {expanded ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}{expanded ? 'Exit full screen' : 'Expand'}
        </button>
      </div>
      {!embedded && <p>{providerMode ? 'Ask about your invitations, availability or how to reply.' : 'Tell me what you need done, or ask how to offer your services.'}</p>}
      {providerMode && history.length === 0 && <div className={styles.assistantLinks}>
        <button type="button" disabled={sending || phase !== 'idle' || listening !== 'off'}
          onClick={() => void sendMessage('Show my open opportunities')}>Show my open opportunities</button>
        <button type="button" disabled={sending || phase !== 'idle' || listening !== 'off'}
          onClick={() => void sendMessage('Check my availability')}>Check my availability</button>
      </div>}
      {status && <div><p role="status">{status}</p><PlanRecoveryLinks payload={recovery}/></div>}
      {needsSignIn && <Link href="/sign-in?next=/assistant">Sign in for live voice</Link>}
      {(expanded || history.length > 0 || partial.You || partial.Assistant || answer || tools) && (
        <div ref={scrollArea} className={styles.liveTranscript} role="region" aria-label="Conversation" tabIndex={0}>
          {history.map(({ role, text, photoAttached }, index) => (
            <p key={index}><strong>{role==='Assistant'?assistantPersonalName:role}</strong>{photoAttached && <span className={styles.assistantPhotoLabel}>Photo attached</span>}{text}</p>
          ))}
          {partial.You && <p><strong>You</strong>{partial.You}</p>}
          {(partial.Assistant || answer) && <p><strong>{assistantPersonalName}</strong>{partial.Assistant || answer}</p>}
          {sending && !answer && <p role="status">Thinking…</p>}
          {tools?.error && <div><p role="status">{tools.error}</p><PlanRecoveryLinks payload={tools.recovery}/></div>}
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
        <input ref={messageInput} aria-label={speechReview ? 'Review and edit spoken instruction' : 'Message Thabo'} placeholder="Type or speak to Thabo" value={draft} maxLength={1400}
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
      {speechReview && <div className={styles.assistantSpeechReview} role="status" aria-live="polite">
        <span>🎤 <strong>Speech ready for review.</strong> Edit the words above before sending. No navigation or other action has started.</span>
        <div>
          <button type="button" onClick={() => messageInput.current?.focus()}>Edit transcript</button>
          <button type="button" onClick={() => { setDraft(''); setSpeechReview(false); setStatus('Transcript cleared. Speak again or type a new instruction.'); }}>Clear</button>
        </div>
      </div>}
      {audioUrl && <audio ref={audioPlayer} className={styles.assistantAudio} controls src={audioUrl} aria-label="Thabo’s spoken reply"
        onPlaying={() => { setVoicePlaying(true); setVoiceStatus(audioTextRef.current.length > maxSpeechCharacters ? 'Reading the first part of the reply…' : 'Thabo is reading your reply…'); }}
        onPause={() => { setVoicePlaying(false); }}
        onEnded={() => { setVoicePlaying(false); setVoiceStatus('Reply finished. Tap Play reply to hear it again.'); }}
        onError={() => { stopSpeaking(); setVoiceStatus('This audio could not play. Tap Play reply to try again.'); }} />}
      {voiceStatus && <div><p role="status" aria-live="polite">{voiceStatus}</p><PlanRecoveryLinks payload={voiceRecovery}/></div>}
      <div className={styles.assistantVoiceOptions}>
        <label className={styles.assistantReadAloud}>
          <input type="checkbox" checked={readReplies} onChange={event => setReadAloud(event.target.checked)} />
          Read replies aloud with AI voice
        </label>
        {phase === 'idle' && lastReply && <button type="button" disabled={sending || voiceLoading || listening !== 'off'}
          onClick={() => voicePlaying ? stopSpeaking(false) : void speak(lastReply)}>
          {voiceLoading ? 'Preparing voice…' : voicePlaying ? 'Stop reading' : 'Play reply'}
        </button>}
        {phase === 'idle' && <button type="button" disabled={sending || preparingPhoto || listening !== 'off'} onClick={() => void startCloudRecording()}>Record with AI</button>}
        {allowVoice && <button type="button" disabled={sending || Boolean(photo) || preparingPhoto || listening !== 'off'}
          onClick={phase === 'idle' ? start : () => stop('Microphone off')}>
          {phase === 'idle' ? 'Talk live' : phase === 'starting' ? 'Cancel connection' : 'End live voice'}
        </button>}
      </div>
      <p className={styles.assistantPrivacy}>AI recordings and spoken replies are processed by Google when you choose voice features. Keep private contact details out of chat. <Link href="/privacy-policy">Privacy notice</Link></p>
    </section>
  );
  return expanded ? createPortal(content, document.body) : content;
}
