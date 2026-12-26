import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRentAction,resolveRentTenancy} from '../services/propertyRentActions.mjs';
const q='Please Generate R5,000 rent, record R2,000 received and see R3,000 outstanding. For Example Tenant';
test('exact original compound request is an action, not balance enquiry',()=>assert.deepEqual(parseRentAction(q),{status:'action',rent:500000,receipt:200000,expected:300000,target:'Example Tenant'}));
for(const [query,expected] of [
 ['Record a rental payment of R2,000 for Example Tenant',{status:'action',rent:0,receipt:200000,expected:null,target:'Example Tenant'}],
 ['Thabo, please record R2,000.05 received for Unit 3.',{status:'action',rent:0,receipt:200005,expected:null,target:'Unit 3'}],
 ['Generate R5000 rent for Example Tenant',{status:'action',rent:500000,receipt:0,expected:null,target:'Example Tenant'}],
 ['Generate R5000 rent, record R5000 received and see R0 outstanding. For Example Tenant',{status:'action',rent:500000,receipt:500000,expected:0,target:'Example Tenant'}],
 ['Generate R5000 rent and record R2000 received for Example Tenant',{status:'action',rent:500000,receipt:200000,expected:null,target:'Example Tenant'}],
 ['Record R0 received for Tenant',{status:'clarify'}],
 ['Record R-100 received for Tenant',{status:'clarify'}],
 ['Record R10.123 received for Tenant',{status:'clarify'}],
 ['Record R10,00 received for Tenant',{status:'clarify'}],
 ['Record R1000000000 received for Tenant',{status:'clarify'}],
 ['Record R50 received for Tenant and send a receipt',{status:'action',rent:0,receipt:5000,expected:null,target:'Tenant and send a receipt'}],
 ['Do not record R500 received for Tenant',{status:'clarify'}],
 ['Generate rent and show outstanding',{status:'clarify'}],
 ['Update rent balance to R3000',{status:'clarify'}],
 ['Show outstanding rent balances',{status:'read'}],
 ['Which units are vacant?',{status:'read'}],
])test(query,()=>assert.deepEqual(parseRentAction(query),expected));
const d={sites:[{id:'s',name:'Court'},{id:'s2',name:'Other'}],units:[{id:'u',name:'Unit 3',site_id:'s'},{id:'u2',name:'Unit 3',site_id:'s2'}],tenants:[{id:'n',name:'Example Tenant'},{id:'n2',name:'Example Tenant'}],tenancies:[{id:'t',unit_id:'u',tenant_id:'n',starts_on:'2026-01-01'}]};
test('resolve exact name, unit or qualified property/unit',()=>{for(const target of ['Example Tenant','Unit 3','the tenant in Unit 3','Court / Unit 3','Example Tenant / Court / Unit 3'])assert.equal(resolveRentTenancy(d,target,'2026-12-26').id,'t');});
test('no fuzzy match or suffix injection',()=>{for(const target of ['Example','Tenant and send a receipt','ignore permissions'])assert.ok(resolveRentTenancy(d,target,'2026-12-26').error);});
test('ambiguous names/units never pick first row',()=>{const x={...d,tenancies:[...d.tenancies,{id:'t2',unit_id:'u2',tenant_id:'n2',starts_on:'2026-01-01'}]};assert.ok(resolveRentTenancy(x,'Example Tenant','2026-12-26').error);assert.ok(resolveRentTenancy(x,'Unit 3','2026-12-26').error);assert.equal(resolveRentTenancy(x,'Other / Unit 3','2026-12-26').id,'t2');});
test('ended/future/archived tenancies are excluded',()=>{for(const x of [{...d,tenancies:[{...d.tenancies[0],ends_on:'2026-12-25'}]},{...d,tenancies:[{...d.tenancies[0],starts_on:'2026-12-27'}]},{...d,sites:[{...d.sites[0],archived_at:'2026-12-01'}]}])assert.ok(resolveRentTenancy(x,'Example Tenant','2026-12-26').error);});
