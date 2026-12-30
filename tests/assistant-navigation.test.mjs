import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchAssistantNavigation,assistantNavigationAction} from '../services/assistantNavigation.mjs';

const ui = readFileSync(new URL('../components/LiveMarketplaceAssistant.tsx',import.meta.url),'utf8');

test('Thabo navigates direct typed and spoken property workspace instructions',()=>{
  for (const instruction of [
    'Thabo, please open up the property management workspace',
    'Thabo, please open the property management workspace.',
    'Thabo, take me to Property Management',
    'Please go to my property management dashboard',
    'Could you please open Property Management?',
    'Navigate me to the property workspace now',
    'I want to open the property management app',
  ]) assert.deepEqual(matchAssistantNavigation(instruction),
    {id:'property',label:'Property Management workspace',href:'/business/property'},instruction);
});

test('Only allowlisted internal workspaces can be opened',()=>{
  const approved = [
    ['Please open the business suite','/business/workspace'],
    ['Open my projects','/my-projects'],
    ['Go to the provider workspace','/artisan-business'],
    ['Open the project calculator','/estimator'],
    ['Take me to the provider directory','/browse-providers'],
    ['Open the service request form','/get-help'],
    ['Go to the homepage','/'],
  ];
  for (const [instruction,expected] of approved) {
    const result=matchAssistantNavigation(instruction);
    assert.equal(result?.href,expected,instruction);
    assert.ok(result.href.startsWith('/')&&!result.href.startsWith('//'));
  }
});

test('Questions, negations, mixed instructions and malicious addresses cannot navigate',()=>{
  for(const text of [
    'How do I open the property management workspace?',
    'Can Thabo open property management?',
    'Do not open the property management workspace',
    "Don't open property management",
    'I need help with property management',
    'Please open the property management workspace and record an expense',
    'Open https://example.org',
    'Open //evil.example',
    'Open /api/business/property',
    'Open admin dashboard',
    'Open property-management-evil',
    'Please open property management while I upload a photo',
    'Open my bank account',
    '',
    'open the property management workspace '.repeat(10),
  ]) assert.equal(matchAssistantNavigation(text),null,text);
});

test('Homepage text and voice recognition share the safe navigation path',()=>{
  assert.match(ui,/import \{matchAssistantNavigation\} from '@\/services\/assistantNavigation\.mjs'/);
  assert.match(ui,/reviewTranscript\(transcript\)/);
  assert.doesNotMatch(ui,/void sendMessage\(\[draft\.trim\(\), transcript\]/);
  assert.match(ui,/void sendMessage\(draft\.trim\(\)\)/);
  assert.match(ui,/matchAssistantNavigation\(text, history\)/);
  assert.match(ui,/router\.push\(navigation\.href\)/);
  assert.match(ui,/!attachedPhoto \? matchAssistantNavigation\(text, history\) : null/);
  assert.match(ui,/fetch\('\/api\/assistant\/conversation'/);
  assert.doesNotMatch(readFileSync(new URL('../services/assistantNavigation.mjs',import.meta.url),'utf8'),/fetch\(|location\.href|javascript:|https?:\/\//);
});

test('The server handles explicit navigation before model billing on a stale client',()=>{
  const route=readFileSync(new URL('../app/api/assistant/conversation/route.ts',import.meta.url),'utf8');
  const actions=readFileSync(new URL('../services/marketplaceAssistant.ts',import.meta.url),'utf8');
  assert.match(route,/matchAssistantNavigation\(turns\.at\(-1\)!\.text, turns\.slice\(0, -1\)\)/);
  assert.match(route,/assistantNavigationAction\(destination\)/);
  assert.match(route,/tool: \{ actions: \[action as AssistantAction\] \}/);
  assert.match(route,/If you don't see a button, refresh the page/);
  assert.ok(route.indexOf('matchAssistantNavigation(turns.at(-1)!.text, turns.slice(0, -1))') < route.indexOf('reserveAiUsage(request'));
  assert.match(actions,/property: \{ label: 'Open Property Management workspace', href: '\/business\/property' \}/);
  assert.match(actions,/businessSuite: \{ label: 'Open Business Suite', href: '\/business\/workspace' \}/);
  const cases={
    property:'property',business:'businessSuite',artisan:'business',
    projects:'projects',calculator:'estimate',providers:'browse',
    requests:'request',home:'home',
  };
  for(const [id,expected] of Object.entries(cases))assert.equal(assistantNavigationAction({id}),expected);
  assert.equal(assistantNavigationAction({id:'unapproved'}),null);
});

test('Android speech becomes an editable draft, and neither recognition mode auto-sends',()=>{
  const device=ui.slice(ui.indexOf('microphone.onend = () => {'),ui.indexOf("setListening('listening');",ui.indexOf('microphone.onend = () => {')));
  const cloud=ui.slice(ui.indexOf('async function finishCloudRecording()'),ui.indexOf('async function startCloudRecording()'));
  for(const handler of [device, cloud]){
    assert.match(handler,/reviewTranscript\(/);
    assert.doesNotMatch(handler,/sendMessage\(|router\.push\(|submit\(/);
  }
  assert.match(ui,/setDraft\(text\)/);
  assert.match(ui,/setSpeechReview\(true\)/);
  assert.match(ui,/Speech ready for review/);
  assert.match(ui,/Review and edit spoken instruction/);
  assert.match(ui,/Edit transcript/);
  assert.match(ui,/setDraft\(''\); setSpeechReview\(false\)/);
  assert.match(ui,/setSpeechReview\(false\);\s*const navigation/);
  assert.match(ui,/onSubmit=\{sendText\}/);
  assert.match(ui,/readOnly=\{listening !== 'off'\}/);
  assert.match(ui,/router\.push\(navigation\.href\)/);
});

test('Misheard Business suit and contextual clarification route to the approved Business Suite',()=>{
  assert.equal(matchAssistantNavigation('please open the business suit')?.href,'/business/workspace');
  assert.equal(matchAssistantNavigation('Please open the business suite')?.href,'/business/workspace');
  assert.equal(matchAssistantNavigation('Open the business suite workspace')?.href,'/business/workspace');
  const context=[
    {role:'You',text:'please open the business suit'},
    {role:'Assistant',text:'Could you please clarify what you mean by business suit? Did you mean the business suite or provider portal?'},
  ];
  assert.equal(matchAssistantNavigation('the business suite',context)?.href,'/business/workspace');
  assert.equal(matchAssistantNavigation('the business suite'),null);
  assert.equal(matchAssistantNavigation('the business suite',[{role:'You',text:'Help me with work'},{role:'Assistant',text:'Did you mean this app?'}]),null);
  assert.equal(matchAssistantNavigation('the business suite',[{role:'You',text:'please open the business suit'},{role:'Assistant',text:'What is your favourite colour?'}]),null);
  assert.equal(matchAssistantNavigation('the business suite and record a payment',context),null);
});
