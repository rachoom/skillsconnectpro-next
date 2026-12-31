import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {finalPropertySpeech,reviewPropertyVoiceTranscript,propertyAgentCloudVoiceEnabled} from '../services/propertyThaboVoice.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const input=read('app/business/property/thabo-voice-input.tsx');
const portal=read('app/business/property/property-portal.tsx');
const route=read('app/api/business/property/assistant/transcribe/route.ts');
const agent=read('app/api/business/property/assistant/route.ts');

test('complete final speech stays verbatim and interim results never become instructions',()=>{
 const finals=[{isFinal:true,0:{transcript:'Record an expense'}},{isFinal:true,0:{transcript:'of R250'}},{isFinal:false,0:{transcript:'R500'}}];
 assert.equal(finalPropertySpeech(finals),'Record an expense of R250');
 assert.deepEqual(reviewPropertyVoiceTranscript(finalPropertySpeech(finals)),{text:'Record an expense of R250',error:''});
 assert.equal(reviewPropertyVoiceTranscript('x'.repeat(501)).text,'');
 assert.equal(reviewPropertyVoiceTranscript(' ').text,'');
 for(const text of ['Teken R250 aan','Faka izindleko zamarandi angu-250','Ngola ditshenyehelo tsa R250'])assert.equal(reviewPropertyVoiceTranscript(text).text,text);
});
test('spoken and typed instructions use the actual property agent with the current organisation',()=>{
 assert.match(portal,/<ThaboVoiceInput organisationId=\{org\} cloudEnabled=\{cloudVoiceEnabled\} disabled=\{thinking\|\|!!rentProposal\|\|!!operationProposal\} onTranscript=\{receiveVoiceInstruction\} onCaptureChange=\{setVoiceCapturing\}/);
 assert.match(portal,/setQuestion\(transcript\);setVoiceDraft\(true\)/);
 assert.doesNotMatch(portal,/appendVoiceTranscript/);
 assert.match(portal,/function ask\(e:FormEvent\)\{e.preventDefault\(\);[\s\S]*?resolvePendingTenantChoice\(pendingTenant.current,org,question,Date.now\(\)\)[\s\S]*?void submitThabo\(command,false,true\);\}else\{[\s\S]*?resolvePendingWorkflowChoice\(pendingWorkflow.current,org,question,Date.now\(\)\)[\s\S]*?if\(expanded\)\{setQuestion\(expanded\);[\s\S]*?\}else void submitThabo\(question\);/);
 assert.match(portal,/if\(expanded\)\{setQuestion\(expanded\);setAnswer\("Review the completed instruction, then Send to Thabo."\);jump\("pm-form-assistant"\);\}/);
 assert.doesNotMatch(portal.slice(portal.indexOf('function receiveVoiceInstruction'),portal.indexOf('function ask')), /submitThabo\(|decideOperation\(/);
 assert.match(portal,/fetch\('\/api\/business\/property\/assistant'.*organisationId:org,question:requestText/);
 assert.match(portal,/if\(res.ok&&j.operationProposal\)/);
 assert.match(portal,/else if\(res.ok&&j.proposal\)/);
 assert.match(portal,/decideRent\('confirm'\)/);
 assert.match(portal,/decideOperation\('confirm'\)/);
 assert.match(portal,/disabled=\{voiceCapturing\|\|thinking\|\|!!rentProposal\|\|!!operationProposal\|\|!question.trim\(\)\}/);
 assert.doesNotMatch(portal,/LiveMarketplaceAssistant|\/api\/assistant\/conversation|\/api\/assistant\/live/);
 assert.match(agent,/pm_thabo_finish_rent/);
 assert.match(agent,/pm_thabo_finish_operation/);
});
test('microphone only publishes reviewed text; AI fallback cannot reach the marketplace or mutate data',()=>{
 assert.match(input,/finalPropertySpeech\(event.results\)/);
 assert.match(input,/callbacks.current.onTranscript\(result.text\)/);
 assert.match(input,/fetch\('\/api\/business\/property\/assistant\/transcribe'/);
 assert.doesNotMatch(input,/\/api\/assistant\/|submitThabo\(|decideRent\(|\.click\(\)/);
 assert.match(input,/Check names, amounts and dates/);
 assert.match(input,/session.abort\(\)/);
 assert.match(input,/aria-live="polite"/);
 for(const language of ['en-ZA','af-ZA','zu-ZA','st-ZA'])assert.ok(input.includes(language)&&route.includes(language),language);
 assert.match(route,/pm_thabo_rent_pilot_enabled/);
 assert.match(route,/reserveAiUsage\(request,/);
 assert.ok(route.indexOf('await reserveAiUsage')<route.indexOf('await ai.models.generateContent'));
 assert.match(route,/settleAiUsage\(reservation/);
 assert.doesNotMatch(route,/pm_thabo_(prepare|finish)|assistant\/conversation|marketplaceAssistant/);
});
test('paid transcription is restricted to the existing exact live pilot',()=>{
 const pilot={environment:'production',cloudEnabled:'true',scope:'owner:workspace',userId:'owner',organisationId:'workspace'};
 assert.equal(propertyAgentCloudVoiceEnabled(pilot),true);
 for(const patch of [{environment:'preview'},{cloudEnabled:'false'},{userId:'different'},{organisationId:'different'},{scope:undefined}])assert.equal(propertyAgentCloudVoiceEnabled({...pilot,...patch}),false);
 assert.match(read('app/business/property/page.tsx'),/propertyAgentCloudVoiceEnabled\(\{/);
 assert.match(route,/Same-origin request required/);
});
test('marketplace and read-only business assistants link directly to the real property agent without rerouting chats',()=>{
 assert.match(read('components/PremiumLanding.tsx'),/Home &amp; marketplace/);
 assert.match(read('components/PremiumLanding.tsx'),/href="\/business\/property\?tab=assistant"/);
 assert.match(read('app/business/workspace/workspace.tsx'),/\/business\/property\?org=.*&tab=assistant/);
 assert.match(read('app/business/workspace/workspace.tsx'),/Business records · read-only/);
});

// Execute the real component's event handlers with a deterministic speech-recognition
// double. This tests asynchronous final results/cancellation without opening a mic.
test('device microphone event flow produces one fresh reviewed instruction and no early submission',async()=>{
 const {createRequire}=await import('node:module');
 const require=createRequire(import.meta.url),ts=require('typescript');
 const helpers=await import('../services/propertyThaboVoice.mjs');
 const slots=[];let index=0,currentSession,output=[],capture=[],fetches=0;
 const react={
  useRef(value){const i=index++;return slots[i]??(slots[i]={current:value});},
  useState(value){const i=index++;if(!(i in slots))slots[i]=value;return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next;}];},
  useEffect(fn){index++;fn();}
 };
 const jsx=(type,props)=>({type,props});
 const requires=name=>{
  if(name==='react')return react;
  if(name==='react/jsx-runtime')return {jsx,jsxs:jsx,Fragment:Symbol('fragment')};
  if(name.includes('propertyThaboVoice'))return helpers;
  if(name.includes('assistantAudio'))return {maxVoiceBytes:800000,maxVoiceSeconds:25};
  if(name.includes('PlanRecoveryLinks'))return {PlanRecoveryLinks:()=>null};
  if(name.endsWith('.css'))return {__esModule:true,default:new Proxy({},{get:(_,key)=>key})};
  throw Error('Unexpected module: '+name);
 };
 class FakeSpeech{
  start(){currentSession=this;}
  stop(){this.onend?.();}
  abort(){this.onend?.();}
 }
 const previousWindow=globalThis.window,previousFetch=globalThis.fetch;
 globalThis.window={SpeechRecognition:FakeSpeech,clearTimeout};
 globalThis.fetch=()=>{fetches++;throw Error('Native speech must not call any API');};
 try{
  const code=ts.transpileModule(input,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const exports={};new Function('require','exports',code)(requires,exports);
  const render=()=>{index=0;return exports.ThaboVoiceInput({organisationId:'org',cloudEnabled:false,disabled:false,onTranscript:text=>output.push(text),onCaptureChange:busy=>capture.push(busy)});};
  function find(node,predicate){if(!node||typeof node!=='object')return;if(predicate(node))return node;for(const child of [node.props?.children].flat()){const result=find(child,predicate);if(result)return result;}}
  const mic=tree=>find(tree,node=>node.type==='button'&&node.props?.['aria-pressed']!==undefined);
  mic(render()).props.onClick();
  currentSession.onresult({results:[{isFinal:false,0:{transcript:'R500'}}]});
  assert.deepEqual(output,[]);
  currentSession.onresult({results:[{isFinal:true,0:{transcript:'Record expense R250'}}]});
  assert.deepEqual(output,[]);
  mic(render()).props.onClick();
  assert.deepEqual(output,['Record expense R250']);
  assert.deepEqual(capture,[true,false]);
  mic(render()).props.onClick();
  currentSession.onresult({results:[{isFinal:true,0:{transcript:'Do not send'}}]});
  const cancel=find(render(),node=>node.type==='button'&&node.props?.children==='Cancel recording');
  cancel.props.onClick();
  assert.deepEqual(output,['Record expense R250']);
  assert.equal(fetches,0);
 }finally{globalThis.window=previousWindow;globalThis.fetch=previousFetch;}
});
