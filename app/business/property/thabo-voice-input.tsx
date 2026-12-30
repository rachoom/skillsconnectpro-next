'use client';

import {useEffect,useRef,useState} from 'react';
import s from './property.module.css';

type SpeechResult={isFinal:boolean;0?:{transcript:string}};
type SpeechResults={length:number;[index:number]:SpeechResult};
type SpeechEvent={resultIndex:number;results:SpeechResults};
type SpeechError={error:string};
type SpeechSession={
 lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;
 onresult:((event:SpeechEvent)=>void)|null;
 onerror:((event:SpeechError)=>void)|null;
 onend:(()=>void)|null;
 start:()=>void;stop:()=>void;abort:()=>void;
};
type SpeechBrowser=Window&{
 SpeechRecognition?:new()=>SpeechSession;
 webkitSpeechRecognition?:new()=>SpeechSession;
};

const languages=[
 {value:'en-ZA',label:'English'},
 {value:'af-ZA',label:'Afrikaans'},
 {value:'zu-ZA',label:'isiZulu'},
 {value:'st-ZA',label:'Sesotho'},
] as const;

const errors:Record<string,string>={
 'not-allowed':'Microphone access was blocked. Allow microphone access in your browser settings and try again.',
 'service-not-allowed':'Speech recognition is unavailable in this browser. You can still type your request.',
 'audio-capture':'No microphone was found. Connect a microphone or type your request.',
 'no-speech':'No speech detected. Tap the microphone and try again.',
 'network':'Speech recognition needs a network connection. Try again or type your request.',
 'language-not-supported':'Your browser does not support speech recognition in this language. Try another language or type your request.',
};

export function ThaboVoiceInput({disabled,onTranscript}:{disabled:boolean;onTranscript:(transcript:string)=>void}){
 const active=useRef<SpeechSession|null>(null);
 const [listening,setListening]=useState(false);
 const [language,setLanguage]=useState<(typeof languages)[number]['value']>('en-ZA');
 const [status,setStatus]=useState('Tap the microphone, speak, then review the transcript before sending.');

 useEffect(()=>()=>{const session=active.current;active.current=null;if(session){session.onresult=null;session.onerror=null;session.onend=null;session.abort();}},[]);
 useEffect(()=>{if(disabled&&active.current){const session=active.current;active.current=null;session.onresult=null;session.onerror=null;session.onend=null;session.abort();setListening(false);setStatus('Recording stopped. Review your request before sending.');}},[disabled]);

 function toggleListening(){
  if(active.current){active.current.stop();setStatus('Finishing transcription…');return;}
  if(disabled)return;
  const browser=window as SpeechBrowser;
  const Recognition=browser.SpeechRecognition??browser.webkitSpeechRecognition;
  if(!Recognition){setStatus('This browser does not support speech recognition. You can type your request or use your keyboard microphone.');return;}
  const session=new Recognition();
  const finalIndexes=new Set<number>();
  let captured=false,failed=false;
  session.lang=language;
  session.continuous=false;
  session.interimResults=true;
  session.maxAlternatives=1;
  session.onresult=(event:SpeechEvent)=>{
   if(active.current!==session)return;
   const finalText:string[]=[];
   let partial='';
   for(let i=event.resultIndex;i<event.results.length;i++){
    const item=event.results[i],text=item?.[0]?.transcript?.trim()??'';
    if(item?.isFinal&&!finalIndexes.has(i)){
     finalIndexes.add(i);
     if(text)finalText.push(text);
    }else if(item&&!item.isFinal&&text)partial=text;
   }
   if(finalText.length){captured=true;onTranscript(finalText.join(' '));setStatus('Speech captured. Check names, amounts and dates before tapping Send to Thabo.');}
   else if(partial)setStatus('Listening: '+partial.slice(0,120));
  };
  session.onerror=(event:SpeechError)=>{
   if(active.current!==session)return;
   failed=true;
   setStatus(event.error==='aborted'?'Recording stopped.':errors[event.error]??'Speech recognition failed. Try again or type your request.');
  };
  session.onend=()=>{
   if(active.current!==session)return;
   active.current=null;setListening(false);
   if(!failed)setStatus(captured?'Check the transcript carefully, then tap Send to Thabo.':'No words captured. Tap the microphone to try again.');
  };
  try{active.current=session;session.start();setListening(true);setStatus('Listening… Speak your request. Tap Stop when finished.');}
  catch{active.current=null;setListening(false);setStatus('Unable to start the microphone. Check browser permissions or type your request.');}
 }

 return <div className={s.thaboVoiceInput} data-property-voice-input>
  <div className={s.thaboVoiceControls}>
   <button type="button" className={s.thaboMicButton} aria-label={listening?'Stop Thabo microphone':'Speak to Thabo'} aria-pressed={listening} onClick={toggleListening} disabled={disabled}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
     <rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"/>
    </svg>
    {listening?'Stop listening':'Speak to Thabo'}
   </button>
   <label className={s.thaboVoiceLanguage}>Speech language
    <select aria-label="Speech recognition language" value={language} disabled={disabled||listening} onChange={e=>setLanguage(e.target.value as typeof language)}>
     {languages.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
   </label>
  </div>
  <p className={s.thaboVoiceStatus} role="status" aria-live="polite">{status}</p>
  <p className={s.thaboVoicePrivacy}>Speech recognition is handled by your browser and may use its speech service. Thabo never sends or saves a voice instruction automatically; review the text first. Language availability varies by browser.</p>
 </div>;
}
