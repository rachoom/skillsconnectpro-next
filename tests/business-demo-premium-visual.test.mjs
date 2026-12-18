import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=(path)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const page=read('app/business/demo/business-demo.tsx');
const css=read('app/business/demo/demo.module.css');

test('Business demonstration has a premium hero, image and real-workspace link',()=>{
 assert.match(page,/aria-labelledby="demo-title"/);
 assert.match(page,/business-hero-team\.webp/);
 assert.match(page,/From first request <span>to finished repair/);
 assert.match(page,/Explore live workspace/);
 assert.match(page,/href="\/business\/workspace"/);
 assert.match(page,/Start walkthrough/);
 assert.match(page,/role="progressbar"/);
 assert.match(page,/className=\{styles\.heroAssurance\}/);
 assert.match(page,/Fictional example only/);
});
test('premium summary tiles show fictional data and remain driven by original state',()=>{
 for(const asset of ['team','properties','maintenance','quotations']){
  assert.match(page,new RegExp('/images/business/icons/'+asset+'\\.webp'));
 }
 assert.match(page,/Riverview Property Co\./);
 assert.match(page,/3 sample sites/);
 assert.match(page,/progress>=3\?rand\(quote\):'Not recorded'/);
});
test('all eight sample steps retain the working state machine and visible icon links',()=>{
 for(const name of ['Request received','Assessment','Contractor identified','Quotation received','Approval','Scheduled','Completion','Maintenance history'])assert.ok(page.includes(name));
 assert.match(page,/progress !== step-1/);
 assert.match(page,/setProgress\(step\)/);
 assert.match(page,/function restart\(\)/);
 assert.match(page,/function record\(event:FormEvent<HTMLFormElement>\)/);
 assert.match(page,/onSubmit=\{record\}/);
 assert.match(page,/workflowIcons\[step\]/);
 assert.match(page,/workflowIcons\[i\]/);
 assert.match(page,/onClick=\{\(\)=>move\(i\)\}/);
 assert.match(page,/aria-current=\{i===step\?'step':undefined\}/);
 assert.match(page,/contentId="stage-panel"/);
 assert.match(page,/Sample properties & contractors/);
 assert.match(page,/className=\{styles\.finalCta\}/);
});
test('demonstration remains local, fictional, and does not silently contact anyone',()=>{
 assert.match(page,/This does not send an invitation\./);
 assert.match(page,/does not contact a real contractor/);
 assert.match(page,/No real contacts or payments/);
 assert.match(page,/fictional workflow/);
 assert.doesNotMatch(page,/\bfetch\s*\(/);
 assert.doesNotMatch(page,/\blocalStorage\b|\bsessionStorage\b/);
});
test('mobile-first cream-and-gold design supports touch, dark/light themes and reduced motion',()=>{
 for(const klass of ['hero','heroVisual','heroActions','metricIcon','stageIcon','stepIcon','recordHeaderIcon','finalCta','stepList']){
  assert.match(css,new RegExp('\\.'+klass+'\\s*\\{'));
 }
 assert.match(css,/@media \(max-width:760px\)/);
 assert.match(css,/@media \(max-width:470px\)/);
 assert.match(css,/:global\(html\[data-scp-theme='light'\]\) \.page/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/\.page a:focus-visible,\.page button:focus-visible/);
 assert.match(css,/background:linear-gradient\(120deg,#ffe34c,#f7c82b\)/);
});
