'use client';

import {useEffect,useRef,useState} from 'react';
import {PlanRecoveryLinks} from '@/components/PlanRecoveryLinks';
import {maxVoiceBytes,maxVoiceSeconds} from '@/services/assistantAudio.mjs';
import {finalPropertySpeech,reviewPropertyVoiceTranscript} from '@/services/propertyThaboVoice.mjs';
import s from './property.module.css';

type SpeechResult={isFinal:boolean;0?:{transcript:string}};
type SpeechResults={length:number;[index:number]:SpeechResult};
type SpeechEvent={results:SpeechResults};
type SpeechSession={
 lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;
 onresult:((event:SpeechEvent)=>void)|null;
 onerror:((event:{error:string})=>void)|null;
 onend:(()=>void)|null;
 start:()=>void;stop:()=>void;abort:()=>void;
};
type SpeechBrowser=Window&{SpeechRecognition?:new()=>SpeechSession;webkitSpeechRecognition?:new()=>SpeechSession};
type Recording={context:AudioContext;stream?:MediaStream;node?:AudioWorkletNode;chunks:Uint8Array[];bytes:number;timer?:number};
const languages=[{value:'en-ZA',label:'English'},{value:'af-ZA',label:'Afrikaans'},{value:'zu-ZA',label:'isiZulu'},{value:'st-ZA',label:'Sesotho'}] as const;
const errors:Record<string,string>={
 'not-allowed':'Microphone access was blocked. Allow microphone access in your browser settings and try again.',
 'service-not-allowed':'Device speech recognition is unavailable.',
 'audio-capture':'No microphone was found.',
 'no-speech':'No speech detected. Try speaking again.',
 'network':'Device speech recognition needs a network connection.',
 'language-not-supported':'Your browser does not support speech recognition in this language.',
};
function dispose(call:Recording){
 window.clearTimeout(call.timer);
 if(call.node){call.node.port.onmessage=null;call.node.disconnect();}
 call.stream?.getTracks().forEach(track=>{track.onended=null;track.stop();});
 void call.context.close().catch(()=>{});
}
type Props={organisationId:string;cloudEnabled:boolean;disabled:boolean;onTranscript:(text:string)=>void;onCaptureChange:(busy:boolean)=>void};
export function ThaboVoiceInput({organisationId,cloudEnabled,disabled,onTranscript,onCaptureChange}:Props){
 const active=useRef<SpeechSession|null>(null),recording=useRef<Recording|null>(null),transcription=useRef<AbortController|null>(null);
 const [phase,setPhase]=useState<'idle'|'listening'|'finishing'>('idle');
 const [language,setLanguage]=useState<(typeof languages)[number]['value']>('en-ZA');
 const [mode,setMode]=useState<'device'|'ai'>('device');
 const [status,setStatus]=useState('Speak a new instruction, then check the words and send to the Property Manager.');
 const [recovery,setRecovery]=useState<unknown>(null);
 const callbacks=useRef({onTranscript,onCaptureChange});
 useEffect(()=>{callbacks.current={onTranscript,onCaptureChange};},[onTranscript,onCaptureChange]);
 function cancelAll(){
  const session=active.current;active.current=null;
  if(session){session.onresult=null;session.onerror=null;session.onend=null;try{session.abort();}catch{}}
  const call=recording.current;recording.current=null;if(call)dispose(call);
  transcription.current?.abort();transcription.current=null;
  callbacks.current.onCaptureChange(false);
 }
 useEffect(()=>()=>cancelAll(),[]);
 useEffect(()=>{if(disabled&&(active.current||recording.current||transcription.current)){cancelAll();setPhase('idle');setStatus('Microphone stopped. Nothing was submitted.');}},[disabled]);
 function finish(){setPhase('idle');callbacks.current.onCaptureChange(false);}
 function publish(raw:unknown){
  const result=reviewPropertyVoiceTranscript(raw);
  if(result.error){setStatus(result.error);return;}
  callbacks.current.onTranscript(result.text);
  setStatus('Instruction captured. Check names, amounts and dates. Tap Send instruction to Thabo.');
 }
 function device(){
  const browser=window as SpeechBrowser,Recognition=browser.SpeechRecognition??browser.webkitSpeechRecognition;
  if(!Recognition){setStatus('This browser does not support device speech recognition.'+(cloudEnabled?' Select AI microphone and try again.':' You can use your keyboard microphone or type.'));return;}
  const session=new Recognition();let transcript='',failed=false;
  session.lang=language;session.continuous=false;session.interimResults=true;session.maxAlternatives=1;
  session.onresult=(event:SpeechEvent)=>{
   if(active.current!==session)return;
   transcript=finalPropertySpeech(event.results);
   const partial=Array.from(event.results).filter(item=>!item.isFinal).map(item=>item[0]?.transcript||'').join(' ');
   setStatus(partial?'Listening: '+partial.slice(0,120):'Listening…');
  };
  session.onerror=(event:{error:string})=>{
   if(active.current!==session)return;
   failed=true;
   setStatus((errors[event.error]??'Speech recognition failed.')+(cloudEnabled?' Try the AI microphone or type.':' Try again or type.'));
  };
  session.onend=()=>{
   if(active.current!==session)return;
   active.current=null;finish();
   if(!failed)publish(transcript);
  };
  try{active.current=session;callbacks.current.onCaptureChange(true);setPhase('listening');session.start();setStatus('Listening… Speak your property instruction.');}
  catch{active.current=null;finish();setStatus('Could not start device microphone. Check permissions or use another input method.');}
 }
 async function finishAi(){
  const call=recording.current;if(!call)return;recording.current=null;dispose(call);
  if(call.bytes<3200){finish();setStatus('No audio captured. Try again.');return;}
  setPhase('finishing');setStatus('Transcribing your instruction…');
  const bytes=new Uint8Array(call.bytes);let offset=0;
  for(const chunk of call.chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const controller=new AbortController();transcription.current=controller;
  try{
   const response=await fetch('/api/business/property/assistant/transcribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organisationId,language,audio:btoa(binary)}),signal:controller.signal});
   const result=await response.json();
   if(controller.signal.aborted||transcription.current!==controller)return;
   if(!response.ok){setRecovery(result);throw new Error(result.error||'AI transcription unavailable.');}
   publish(result.transcript);
  }catch(error){if(!controller.signal.aborted)setStatus(error instanceof Error?error.message:'AI transcription failed. Try again or type.');}
  finally{if(transcription.current===controller){transcription.current=null;finish();}}
 }
 async function startAi(){
  if(!cloudEnabled||!navigator.mediaDevices?.getUserMedia||!window.AudioContext||!window.AudioWorkletNode){setStatus('AI recording is not available in this browser. Try the device microphone or type.');return;}
  let call:Recording|undefined;
  try{
   call={context:new AudioContext(),chunks:[],bytes:0};recording.current=call;
   const current=call;
   callbacks.current.onCaptureChange(true);setPhase('listening');setStatus('Requesting microphone access…');
   await current.context.resume();
   if(recording.current!==current)return;
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
   if(recording.current!==current){stream.getTracks().forEach(track=>track.stop());return;}
   current.stream=stream;
   for(const track of stream.getAudioTracks())track.onended=()=>{if(recording.current===current)void finishAi();};
   await current.context.audioWorklet.addModule('/live-assistant-microphone.js');
   if(recording.current!==current)return;
   const node=new AudioWorkletNode(current.context,'live-assistant-microphone');current.node=node;
   const silence=current.context.createGain();silence.gain.value=0;
   node.port.onmessage=({data}:MessageEvent<ArrayBuffer>)=>{
    if(recording.current!==current)return;
    const chunk=new Uint8Array(data);
    if(current.bytes+chunk.length>maxVoiceBytes){void finishAi();return;}
    current.chunks.push(chunk);current.bytes+=chunk.length;
   };
   current.context.createMediaStreamSource(stream).connect(node).connect(silence).connect(current.context.destination);
   current.timer=window.setTimeout(()=>void finishAi(),maxVoiceSeconds*1000);
   setStatus('Recording for AI transcription. Speak, then tap Stop listening (up to 25 seconds).');
  }catch(error){
   if(call&&recording.current!==call)return;
   if(call){recording.current=null;dispose(call);}
   finish();setStatus(error instanceof DOMException&&error.name==='NotAllowedError'?'Microphone permission was denied. Allow it then try again.':'Recording could not start. Try the device microphone or type.');
  }
 }
 function toggle(){
  if(disabled||phase==='finishing')return;
  if(recording.current){void finishAi();return;}
  if(active.current){setPhase('finishing');setStatus('Finishing transcription…');try{active.current.stop();}catch{cancelAll();finish();setStatus('Microphone stopped. Try again.');}return;}
  setRecovery(null);
  if(mode==='ai'&&cloudEnabled)void startAi();else device();
 }
 return <div className={s.thaboVoiceInput} data-property-voice-input>
  <div className={s.thaboVoiceControls}>
   <button type="button" className={s.thaboMicButton} aria-label={phase==='listening'?'Stop Thabo microphone':'Speak instruction to Thabo Property Manager'} aria-pressed={phase==='listening'} onClick={toggle} disabled={disabled||phase==='finishing'}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"/></svg>
    {phase==='listening'?'Stop listening':phase==='finishing'?'Transcribing…':'Speak instruction'}
   </button>
   <label className={s.thaboVoiceLanguage}>Speech language<select aria-label="Speech recognition language" value={language} disabled={disabled||phase!=='idle'} onChange={e=>setLanguage(e.target.value as typeof language)}>{languages.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
   {cloudEnabled&&<label className={s.thaboVoiceLanguage}>Microphone<select value={mode} disabled={disabled||phase!=='idle'} onChange={e=>setMode(e.target.value==='ai'?'ai':'device')}><option value="device">Device (no SCP AI cost)</option><option value="ai">AI transcription (uses allowance)</option></select></label>}
   {phase!=='idle'&&<button type="button" className={s.thaboCancel} onClick={()=>{cancelAll();finish();setStatus('Recording cancelled. Nothing was sent.');}}>Cancel recording</button>}
  </div>
  <p className={s.thaboVoiceStatus} role="status" aria-live="polite">{status}</p>
  <PlanRecoveryLinks payload={recovery}/>
  <p className={s.thaboVoicePrivacy}>{mode==='ai'&&cloudEnabled?'AI transcription sends short microphone audio to Gemini and uses the existing AI allowance.':'Device transcription is handled by your browser and may use its speech service.'} Neither mode executes an instruction. Check the text, send to the property agent, and confirm any proposed changes.</p>
 </div>;
}
