import test from 'node:test';
import assert from 'node:assert/strict';
import {propertyScrollTarget} from '../services/propertyScrollTarget.mjs';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../app/business/property/property-portal.tsx',import.meta.url),'utf8');

test('each editable function opens the appropriate form or working controls',()=>{
 const expected={overview:'pm-overview',sites:'pm-form-site',units:'pm-form-unit',tenants:'pm-form-tenant',leases:'pm-form-tenancy',rent:'pm-form-ledger',utilities:'pm-form-reading',expenses:'pm-form-expense',maintenance:'pm-form-maintenance',documents:'pm-form-document',reports:'pm-records-reports',assistant:'pm-form-assistant',settings:'pm-form-settings'};
 for(const [tab,target] of Object.entries(expected))assert.equal(propertyScrollTarget({tab,canManage:true,canFinance:true,owner:true,hasMeters:true}),target);
 assert.equal(propertyScrollTarget({tab:'utilities',canFinance:true,hasMeters:false}),'pm-form-meter');
});
test('read-only, filtered and disabled modules open their available sections',()=>{
 for(const tab of ['sites','units','tenants','leases','rent','utilities','expenses','maintenance','documents','reports','settings'])assert.equal(propertyScrollTarget({tab}),'pm-records-'+tab);
 assert.equal(propertyScrollTarget({tab:'settings',canManage:true}),'pm-import');
 for(const [tab,filter] of [['units','vacant'],['tenants','active'],['leases','ending'],['maintenance','urgent'],['rent','arrears']])assert.equal(propertyScrollTarget({tab,filter,canManage:true,canFinance:true}),'pm-records-'+tab);
 assert.equal(propertyScrollTarget({tab:'rent',enabled:false,canFinance:true}),'pm-inactive');
});
test('all scroll targets correspond to real property sections or existing form actions',()=>{
 const explicit=new Set([...src.matchAll(/id="(pm-[^"]+)"/g)].map(m=>m[1]));
 const forms=new Set([...src.matchAll(/editor\('([a-z_]+)'/g)].map(m=>'pm-form-'+m[1]));
 for(const tab of ['overview','sites','units','tenants','leases','rent','utilities','expenses','maintenance','documents','reports','assistant','settings']){
  for(const options of [{},{canManage:true,canFinance:true,owner:true,hasMeters:true},{canManage:true,canFinance:true,hasMeters:false},{enabled:false}]){
   const id=propertyScrollTarget({tab,...options});assert.ok(explicit.has(id)||forms.has(id),id+' missing');
  }
 }
});

test('local tile navigation and edit actions request the actual section without menu re-scroll',()=>{
 assert.match(src,/usePropertyAutoScroll\(scrollRequest\)/);
 assert.match(src,/scrollOnSelect=\{false\}/);
 assert.match(src,/function editRecord\(action:string,values:Row\)\{setEditing\(values\);jump\('pm-form-'\+action\);\}/);
 for(const action of ['site','unit','tenant'])assert.ok(src.includes("editRecord('"+action+"'"));
});
