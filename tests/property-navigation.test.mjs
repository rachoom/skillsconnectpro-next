import test from 'node:test';
import assert from 'node:assert/strict';
import {normalisePropertyTab,propertyWorkspaceHref,propertyModules} from '../services/propertyNavigation.mjs';

test('all six public property tiles open their own real workspace function',()=>{
 assert.deepEqual(propertyModules.map(m=>m.id),['sites','tenants','rent','maintenance','reports','assistant']);
 for(const m of propertyModules)assert.equal(m.href,'/business/property?tab='+m.id);
});

test('workspace selection and first workspace setup retain the chosen destination',()=>{
 const selected=propertyWorkspaceHref({org:'test-org',tab:'tenants'});
 const created=propertyWorkspaceHref({newWorkspace:true,tab:'tenants'});
 assert.equal(selected,'/business/property?org=test-org&tab=tenants');
 assert.equal(created,'/business/property?new=1&tab=tenants');
 const auth='/sign-in?next='+encodeURIComponent(selected);
 assert.equal(new URL(auth,'https://example.invalid').searchParams.get('next'),selected);
});

test('known filters round-trip while unknown or malicious tabs remain local',()=>{
 assert.equal(propertyWorkspaceHref({org:'a&b',tab:'units',filter:'vacant'}),'/business/property?org=a%26b&tab=units&filter=vacant');
 for(const bad of ['__proto__','constructor','https://example.invalid','unknown',null,[]]){
  assert.equal(normalisePropertyTab(bad),'');
  assert.equal(propertyWorkspaceHref({tab:bad,filter:'ignored'}),'/business/property');
 }
});
