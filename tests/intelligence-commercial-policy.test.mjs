import test from 'node:test';
import assert from 'node:assert/strict';
import {commercialPlans,aiAllocation} from '../services/intelligence/commercialPolicy.mjs';
test('approved flagship prices and distinct codes',()=>{
 assert.equal(new Set(commercialPlans.map(p=>p.code)).size,commercialPlans.length);
 for(const [code,price] of [['personal_gold_monthly',6900],['growth_monthly',12900],['property_gold',39900]]) assert.equal(commercialPlans.find(p=>p.code===code).priceCents,price);
});
test('allocation protects validation ceiling and rejects invalid revenue',()=>{
 assert.deepEqual(aiAllocation(10000),{normalCents:2000,reserveCents:1000,protectedCents:3000,validationLimitCents:3000});
 assert.equal(aiAllocation(1000000).validationLimitCents,50000);
 assert.equal(aiAllocation(0).validationLimitCents,0);
 for(const x of [-1,NaN,1.5,Infinity]) assert.throws(()=>aiAllocation(x),RangeError);
});
