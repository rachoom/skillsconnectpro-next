import {GoogleGenAI,ThinkingLevel} from '@google/genai';
import {NextResponse} from 'next/server';
import {getAuthenticatedAccount} from '@/services/supabase/server';
import {getSupabasePublicConfig} from '@/services/supabase/config';
import {assistantVoiceUsage,reserveAiUsage,settleAiUsage,releaseAiUsage,withAiUsageCookie,type UsageReservation} from '@/services/aiUsageGuard';
import {enforcePublicRequestLimit,publicRequestError,readBoundedJson} from '@/services/publicRequestGuard';
import {maxVoiceBytes,pcmWav} from '@/services/assistantAudio.mjs';
import {GOOGLE_MODELS} from '@/services/aiModelRouter.mjs';
import {propertyAgentCloudVoiceEnabled} from '@/services/propertyThaboVoice.mjs';

export const runtime='nodejs';
export const maxDuration=45;
const headers={'Cache-Control':'private, no-store'};
const reply=(body:Record<string,unknown>,status=200)=>NextResponse.json(body,{status,headers});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const languages=['en-ZA','af-ZA','zu-ZA','st-ZA'];

// This route turns audio into text only. It cannot invoke a property action or a marketplace chat.
// The reviewed text is submitted separately to the existing property-agent action endpoint.
export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'Same-origin request required.'},403);
 let reservation:UsageReservation|null=null;
 try{
  const {supabase,user}=await getAuthenticatedAccount();
  if(!user)return reply({error:'Please sign in to your property workspace.'},401);
  const b=await readBoundedJson(request,Math.ceil(maxVoiceBytes/3)*4+2000);
  if(typeof b.organisationId!=='string'||!uuid.test(b.organisationId))return reply({error:'Select a valid property workspace.'},400);
  if(!propertyAgentCloudVoiceEnabled({environment:process.env.VERCEL_ENV,cloudEnabled:process.env.SCP_ASSISTANT_CLOUD_VOICE_ENABLED,scope:process.env.THABO_TOOL_ENGINE_LIVE_SCOPE,userId:user.id,organisationId:b.organisationId})||new URL(getSupabasePublicConfig().url).hostname!=='vnpafurjyexvmghuwemm.supabase.co')return reply({error:'AI microphone is not enabled for this workspace. Use device microphone or type.'},403);
  const pilot=await supabase.rpc('pm_thabo_rent_pilot_enabled',{p_org:b.organisationId});
  if(pilot.error||pilot.data!==true)return reply({error:'The agentic pilot is unavailable for this workspace. No audio was processed.'},403);
  if(typeof b.language!=='string'||!languages.includes(b.language))return reply({error:'Choose a supported speech language.'},400);
  const raw=b.audio;
  if(typeof raw!=='string'||raw.length>Math.ceil(maxVoiceBytes/3)*4||raw.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))return reply({error:'Invalid audio.'},400);
  const pcm=Buffer.from(raw,'base64');
  if(pcm.length<3200||pcm.length>maxVoiceBytes||pcm.length%2||pcm.toString('base64')!==raw)return reply({error:'Record a short instruction (up to 25 seconds).'},400);
  const limited=await enforcePublicRequestLimit(request,'assistant_cloud_voice',30);if(limited)return limited;
  const apiKey=process.env.GEMINI_API_KEY;
  if(!apiKey)return reply({error:'AI microphone unavailable. Use the device microphone or type.'},503);
  const guarded=await reserveAiUsage(request,{...assistantVoiceUsage('assistant_transcription'),accountId:user.id});
  if(!guarded.allowed)return guarded.response;
  if(!guarded.reservation)return reply({error:'AI voice budget is unavailable.'},503);
  reservation=guarded.reservation;
  const ai=new GoogleGenAI({apiKey,httpOptions:{apiVersion:'v1beta',timeout:35000}});
  const result=await ai.models.generateContent({
   model:GOOGLE_MODELS.reasoning,
   contents:[{inlineData:{mimeType:'audio/wav',data:Buffer.from(pcmWav(pcm,16000)).toString('base64')}},
    'Transcribe the spoken instruction verbatim. Do not answer, execute, translate, add words or infer missing names, dates or amounts. Recognise South African English, Afrikaans, isiZulu, Sesotho and code-switching. Return only the transcript, or empty text for silence or unintelligible audio. Language hint: '+b.language],
   config:{maxOutputTokens:1000,thinkingConfig:{thinkingLevel:ThinkingLevel.LOW},abortSignal:request.signal}
  });
  await settleAiUsage(reservation,GOOGLE_MODELS.reasoning,result,true);
  const transcript=result.text?.trim()||'';
  if(transcript.length>500)return withAiUsageCookie(reply({error:'Instruction too long. Speak a shorter instruction; nothing was sent.'},400),reservation);
  return withAiUsageCookie(reply({transcript}),reservation);
 }catch(error){
  await releaseAiUsage(reservation);
  return publicRequestError(error)??reply({error:'AI transcription unavailable. Use the device microphone or type.'},503);
 }
}
