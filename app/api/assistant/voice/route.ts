import { GoogleGenAI, ThinkingLevel, Modality } from '@google/genai';
import { NextResponse } from 'next/server';
import { assistantConversationEnabled } from '@/services/marketplaceAssistant';
import { assistantVoiceUsage, releaseAiUsage, reserveAiUsage, settleAiUsage, withAiUsageCookie, type UsageReservation } from '@/services/aiUsageGuard';
import { enforcePublicRequestLimit, publicRequestError, readBoundedJson } from '@/services/publicRequestGuard';
import { maxVoiceBytes, maxSpeechCharacters, pcmWav, normalizeSpeechAudio } from '@/services/assistantAudio.mjs';
import { readAssistantLanguage } from '@/services/assistantLanguage.mjs';
import { GOOGLE_MODELS } from '@/services/aiModelRouter.mjs';

export const runtime = 'nodejs';
export const maxDuration = 45;
const privateHeaders = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  if (!assistantConversationEnabled() || process.env.SCP_ASSISTANT_CLOUD_VOICE_ENABLED === 'false' ||
    (process.env.VERCEL_ENV === 'production' && process.env.SCP_ASSISTANT_CLOUD_VOICE_ENABLED !== 'true')) {
    return NextResponse.json({ error: 'AI voice is not enabled here.' }, { status: 503, headers: privateHeaders });
  }
  let reservation: UsageReservation | null = null;
  let stage = 'request';
  try {
    const limited = await enforcePublicRequestLimit(request, 'assistant_cloud_voice', 30);
    if (limited) return limited;
    const body = await readBoundedJson(request, Math.ceil(maxVoiceBytes / 3) * 4 + 2000);
    const language = readAssistantLanguage(body.language);
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'AI voice is unavailable.' }, { status: 503, headers: privateHeaders });
    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta', timeout: 35_000 } });
    if (body.mode === 'transcribe') {
      const raw = body.audio;
      if (typeof raw !== 'string' || raw.length > Math.ceil(maxVoiceBytes / 3) * 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || raw.length % 4 !== 0) {
        return NextResponse.json({ error: 'Invalid audio.' }, { status: 400, headers: privateHeaders });
      }
      const pcm = Buffer.from(raw, 'base64');
      if (pcm.length < 3200 || pcm.length > maxVoiceBytes || pcm.length % 2 || pcm.toString('base64') !== raw) {
        return NextResponse.json({ error: 'Record a short message (up to 25 seconds).' }, { status: 400, headers: privateHeaders });
      }
      const guarded = await reserveAiUsage(request, assistantVoiceUsage('assistant_transcription'));
      if (!guarded.allowed) return guarded.response;
      if (!guarded.reservation) return NextResponse.json({ error: 'AI voice budget is unavailable.' }, { status: 503 });
      reservation = guarded.reservation;
      const response = await ai.models.generateContent({
        model: GOOGLE_MODELS.reasoning,
        contents: [{ inlineData: { mimeType: 'audio/wav', data: Buffer.from(pcmWav(pcm,16000)).toString('base64') } },
          'Transcribe exactly the spoken message, without translating or answering it. Recognise South African English, isiZulu, Sesotho and mixed-language speech. Return only the transcript, or an empty string for silence or unintelligible audio. Preferred language hint: ' + language],
        config: { maxOutputTokens: 1000, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }, abortSignal: request.signal },
      });
      // A conservative fixed settlement for now: audio input has different billing
      // rates from text; retain the reservation amount rather than undercount it.
      await settleAiUsage(reservation, GOOGLE_MODELS.reasoning, response, true);
      const transcript = response.text?.trim().slice(0,1400) || '';
      return withAiUsageCookie(NextResponse.json({ transcript }, { headers: privateHeaders }), reservation);
    }
    if (body.mode === 'speak') {
      stage = 'speech-reservation';
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > maxSpeechCharacters) return NextResponse.json({ error: 'Choose a short reply to read aloud.' }, { status: 400, headers: privateHeaders });
      const guarded = await reserveAiUsage(request, assistantVoiceUsage('assistant_speech'));
      if (!guarded.allowed) return guarded.response;
      if (!guarded.reservation) return NextResponse.json({ error: 'AI voice budget is unavailable.' }, { status: 503 });
      reservation = guarded.reservation;
      const model = GOOGLE_MODELS.speech;
      stage = 'speech-provider';
      const response = await ai.models.generateContent({
        model,
        // Current TTS treats text as a verbatim transcript, unlike older previews.
        contents: [{ parts: [{ text }] }],
        config: { responseModalities: [Modality.AUDIO], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } }, maxOutputTokens: 4500, abortSignal: request.signal },
      });
      await settleAiUsage(reservation, model, response);
      stage = 'speech-format';
      const data = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData?.data)?.inlineData;
      if (!data?.data || !data.mimeType) {
        console.warn('[assistant-voice]', { stage, model, reason: 'missing_audio' });
        return withAiUsageCookie(NextResponse.json({ error: 'AI speech could not be generated.' }, { status: 502, headers: privateHeaders }), reservation);
      }
      const wave = normalizeSpeechAudio(Buffer.from(data.data, 'base64'), data.mimeType);
      console.info('[assistant-voice]', { stage: 'speech-ready', model, bytes: wave.byteLength });
      return withAiUsageCookie(new NextResponse(wave.buffer as ArrayBuffer, { headers: { ...privateHeaders, 'Content-Type': 'audio/wav' } }), reservation);
    }
    return NextResponse.json({ error: 'Unsupported voice request.' }, { status: 400, headers: privateHeaders });
  } catch (error) {
    await releaseAiUsage(reservation);
    const code = error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : undefined;
    console.warn('[assistant-voice]', { stage, code, aborted: request.signal.aborted });
    return publicRequestError(error) ?? NextResponse.json({ error: 'AI voice is temporarily unavailable.' }, { status: 503, headers: privateHeaders });
  }
}
