import test from 'node:test';import assert from 'node:assert/strict';
import {calculateFinancialMonth,moneyInput,goalCents,goalDate} from '../services/intelligence/financialReconciliation.mjs';
test('net collections, commitments and capital remain distinct',()=>{
 const f=calculateFinancialMonth({gross_collected_cents:100000,fees_cents:5000,refunds_cents:5000,taxes_cents:10000,outstanding_obligations_cents:20000,founding_capital_cents:500000,supplier_ai_cents:9000,other_costs_cents:10000},10000);
 assert.equal(f.net,80000);assert.equal(f.eligible,60000);assert.equal(f.normalCents,12000);assert.equal(f.reserveCents,6000);assert.equal(f.aiVariance,-1000);assert.equal(f.availableAfterObligations,41000);assert.equal(goalCents,100000000);assert.equal(goalDate,'2027-06-15');
 assert.throws(()=>moneyInput('NaN'));assert.equal(moneyInput('49.99'),4999);
});
