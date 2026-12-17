import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');

test('production business entry points never offer the fictional demo',()=>{
 for(const path of ['app/business/page.tsx','app/business/workspace/workspace.tsx','app/business/property/property-portal.tsx']){
  assert.doesNotMatch(read(path),/\/business\/demo|view=preview|Tenant portal preview|Illustrative (view|operations overview)|Commercial pilot/);
 }
});

test('standalone design previews are explicitly restricted to preview and development environments',()=>{
 for(const path of ['app/business/demo/page.tsx','app/business/visual-preview/page.tsx','app/business/property/header-preview/page.tsx','app/customer-workspace-preview/page.tsx','app/project-overview-preview/page.tsx','app/provider-opportunity-preview/page.tsx','app/provider-claim-preview/page.tsx']){
  const source=read(path);
  assert.match(source,/process\.env\.VERCEL_ENV!=='preview'&&process\.env\.NODE_ENV!=='development'\)(notFound|redirect)\(/);
  assert.match(source,/dynamic='force-dynamic'/);
 }
});

test('tenant portal uses verified tenant data, with tenancy-scoped notices and separate staff management',()=>{
 const page=read('app/business/tenant/page.tsx');
 assert.match(page,/pm_tenant_snapshot/);
 assert.match(page,/\.in\('tenancy_id',tenancyIds\)/);
 assert.match(page,/\.eq\('user_id',user\.id\)/);
 assert.match(page,/\.eq\('organisation_id',org\)/);
 assert.match(page,/Account linked/);
 assert.doesNotMatch(page,/preview-tenancy|preview-document|sample apartment|fictional records/i);
 assert.doesNotMatch(read('app/business/tenant/tenant-portal.tsx'),/preview only|sample tenancy|fictional records/i);
});

test('maintenance scheduling records an agreed visit and links to an actual contractor contact',()=>{
 const actions=read('app/business/workspace/requests/[id]/request-actions.tsx');
 assert.match(actions,/Have you agreed the visit with the contractor/);
 assert.match(actions,/Mark visit arranged/);
 const contact=read('app/business/workspace/contractor-contact.tsx');
 assert.match(contact,/contractor\.contact_phone/);
 assert.match(contact,/contractor\.contact_email/);
 assert.match(contact,/'tel:'/);
 assert.match(contact,/'mailto:'/);
});
