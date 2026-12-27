import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../app/business/property/property-portal.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../app/business/property/property.module.css',import.meta.url),'utf8');
const scroll=readFileSync(new URL('../app/business/property/property-auto-scroll.tsx',import.meta.url),'utf8');
test('persistent launcher opens an accessible native dialog without switching or remounting workspace tabs',()=>{
 assert.match(src,/className=\{s.thaboLauncher\} onClick=\{openAssistant\}/);
 assert.match(src,/function openAssistant\(\)\{if\(tab==='assistant'\)\{jump\(assistantStep\(\)\);return;\}setAssistantOpen\(true\);jump\(assistantStep\(\)\);\}/);
 assert.match(src,/assistantOpen&&tab!=='assistant'&&<dialog/);
 assert.match(src,/assistantDialog.current\?\.showModal\(\)/);
 assert.match(src,/onClose=\{\(\)=>setAssistantOpen\(false\)\}/);
 assert.match(src,/aria-label="Close Thabo and return to workspace"/);
 assert.match(css,/\.thaboLauncher\{position:fixed/);
 assert.match(css,/\.thaboDialog\{position:fixed/);
});
test('one shared question, preview and result state; modal scroll never targets background',()=>{
 assert.equal([...src.matchAll(/id="pm-form-assistant"/g)].length,1);
 assert.match(src,/tab==='assistant'&&assistantPanel/);
 assert.match(src,/<\/div>\{assistantPanel\}<\/dialog>/);
 assert.match(src,/function closeAssistant\(\)\{assistantDialog.current\?\.close\(\);setAssistantOpen\(false\);\}/);
 assert.match(scroll,/dialog&&!dialog.contains\(target\)/);
 assert.match(src,/closeAssistant\(\);\s*go\('rent','','pm-records-rent'\)/);
});


test('a validated rent restatement is reviewable or editable, never an automatic confirmation',()=>{
 assert.match(src,/j\.suggestedRentCommand/);
 assert.ok(src.includes('submitThabo(suggestedRentCommand,true)'));
 assert.ok(src.includes('Review proposed action'));
 assert.ok(src.includes('Edit instruction'));
 assert.ok(src.includes('reviewSuggestedRent?{reviewSuggestedRent:true}:{}'));
 assert.ok(src.includes("onClick={()=>decideRent('confirm')}"));
 assert.ok(src.includes("jump('pm-assistant-preview')"));
});
test('operation review uses a separate preview-only flag and saved records load an authenticated fresh page',()=>{
 assert.match(src,/submitThabo\(suggestedOperationCommand,false,true\)/);
 assert.match(src,/reviewSuggestedOperation\?\{reviewSuggestedOperation:true\}/);
 assert.match(src,/window\.location\.assign\(propertyWorkspaceHref\(\{org,tab:t,filter:'records'\}\)/);
 assert.match(src,/filter==='records'\|\|active\.some/);
 assert.match(src,/filter==='records'\|\|\(units\.some/);
 assert.match(src,/Not saved yet/);
});
