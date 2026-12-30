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
  assert.match(ui,/void sendMessage\(\[draft\.trim\(\), transcript\]/);
  assert.match(ui,/void sendMessage\(draft\.trim\(\)\)/);
  assert.match(ui,/matchAssistantNavigation\(text\)/);
  assert.match(ui,/router\.push\(navigation\.href\)/);
  assert.match(ui,/!attachedPhoto \? matchAssistantNavigation\(text\) : null/);
  assert.match(ui,/fetch\('\/api\/assistant\/conversation'/);
  assert.doesNotMatch(readFileSync(new URL('../services/assistantNavigation.mjs',import.meta.url),'utf8'),/fetch\(|location\.href|javascript:|https?:\/\//);
});

test('The server handles explicit navigation before model billing on a stale client',()=>{
  const route=readFileSync(new URL('../app/api/assistant/conversation/route.ts',import.meta.url),'utf8');
  const actions=readFileSync(new URL('../services/marketplaceAssistant.ts',import.meta.url),'utf8');
  assert.match(route,/matchAssistantNavigation\(turns\.at\(-1\)!\.text\)/);
  assert.match(route,/assistantNavigationAction\(destination\)/);
  assert.match(route,/tool: \{ actions: \[action as AssistantAction\] \}/);
  assert.match(route,/If you don't see a button, refresh the page/);
  assert.ok(route.indexOf('matchAssistantNavigation(turns.at(-1)!.text)') < route.indexOf('reserveAiUsage(request'));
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
