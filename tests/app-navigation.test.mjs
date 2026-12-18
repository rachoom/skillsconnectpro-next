import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appNavigationFallback,isSafeAppHistoryEntry} from '../services/appNavigation.mjs';
const org='12345678-1234-1234-1234-123456789abc';
test('direct record links and workspace views fall back to the correct parent',()=>{
 assert.equal(appNavigationFallback('/business/workspace/contractors/record','?org='+org),'/business/workspace?org='+org+'&tab=contractors&focus=records');
 assert.equal(appNavigationFallback('/business/workspace','?org='+org+'&tab=assistant'),'/business/workspace?org='+org+'&tab=overview');
 assert.equal(appNavigationFallback('/business/property','?org='+org+'&tab=rent'),'/business/property?org='+org+'&tab=overview');
 assert.equal(appNavigationFallback('/my-projects/abc'),'/my-projects');
 assert.equal(appNavigationFallback('/artisan-business/opportunity/abc'),'/artisan-business');
 assert.equal(appNavigationFallback('/sign-in','?next=https://example.org'),'/');
});
test('back navigation stays within the origin and skips authentication callbacks',()=>{
 const origin='https://www.skillsconnectpro.co.za';
 assert.equal(isSafeAppHistoryEntry(origin+'/business/workspace?tab=assistant',origin),true);
 assert.equal(isSafeAppHistoryEntry('https://other.example/',origin),false);
 assert.equal(isSafeAppHistoryEntry(origin+'/auth/callback',origin),false);
 assert.equal(isSafeAppHistoryEntry(origin+'/sign-in',origin),false);
 assert.equal(isSafeAppHistoryEntry(null,origin),false);
});
test('global navigation appears in the root layout and workspace tabs have history restoration',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('app/layout.tsx'),/<AppNavigation\s*\/>/);
 for(const p of ['app/business/workspace/workspace.tsx','app/business/property/property-portal.tsx','app/my-projects/[id]/project-workspace.tsx']){
  const s=read(p);assert.match(s,/pushWorkspaceLocation\(/);assert.match(s,/addEventListener\('popstate'/);
 }
});
