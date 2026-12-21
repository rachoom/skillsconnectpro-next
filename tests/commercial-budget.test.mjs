import test from 'node:test';import assert from 'node:assert/strict';
import {configuredBudget,budgetStatus,monthInSouthAfrica,budgetRequestCents} from '../services/intelligence/budgetPolicy.mjs';
test('hard ceiling, threshold boundaries and truthful overage',()=>{
 assert.equal(configuredBudget('1000000'),50000);assert.equal(configuredBudget('50000'),50000);
 assert.equal(configuredBudget('invalid'),50000);
 assert.equal(budgetStatus(39999,0,50000).threshold,0);
 assert.equal(budgetStatus(39999,1,50000).threshold,80);
 assert.equal(budgetStatus(44000,1000,50000).threshold,90);
 assert.deepEqual(budgetStatus(50100,100,50000),{used:50200,remaining:0,overage:200,threshold:100});
});
test('South Africa month rollover and proposed increases do not change ceiling',()=>{
 assert.equal(monthInSouthAfrica(new Date('2026-12-31T22:00:00Z')),'2027-01-01');
 assert.equal(budgetRequestCents('750.00',50000),75000);
 assert.throws(()=>budgetRequestCents('500',50000));assert.throws(()=>budgetRequestCents('1e4',50000));
 assert.equal(configuredBudget('75000'),50000);
});
