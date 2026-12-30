import {test} from 'node:test';
import assert from 'node:assert/strict';
import {financialInstruction} from '../services/propertyThaboFinancial.mjs';
import {ledgerSummary} from '../services/propertyFinance.js';
import {seed,pilot,actual} from './fixtures/thabo-day-zero-dev.mjs';
const today='2026-12-30';
const parse=(q,d=seed())=>financialInstruction(q,d,today,pilot);
test('five independently grounded financial verbs and precise cents',()=>{
 for(const [q,action,tenancyId,amountCents,reason] of [
  ['Capture a deposit of R1500 for my test tenant','deposit_receipt',pilot,150000,null],
  ['Record a deposit refund of R300.25 for Nandi','deposit_refund',actual,30025,null],
  ['Transfer R100 from my test tenant’s deposit to rent','deposit_allocation',pilot,10000,null],
  ['Give Nandi a rental discount of R75','rent_credit',actual,7500,null],
  ['Reverse Nandi’s most recent rent payment because duplicate receipt','payment_reversal',actual,null,'duplicate receipt']
 ]) assert.deepEqual(parse(q),{status:'prepare',action,tenancyId,amountCents,reason},q);
});
test('financial instruction does not imply a bank payment, waive a balance or guess a reason',()=>{
 assert.match(parse('Refund R300 from Nandi’s deposit').answer,/already paid/);
 assert.match(parse('Reverse Nandi’s most recent rent payment').answer,/correction reason/);
 for(const q of [
  'Do not capture a deposit of R1500 for my test tenant',
  'Capture a deposit of R1500 for my test tenant and pay R200',
  'Capture a deposit of R-1500 for my test tenant',
  'Capture a deposit of USD1500 for my test tenant',
  'Capture a deposit of R1500.123 for my test tenant',
  'Capture a deposit of R0 for my test tenant',
  'Capture a deposit of R100001 for my test tenant',
  'Capture a deposit of R1500 for Nandi tomorrow',
  'Reverse Nandi’s most recent rent payment because duplicate receipt and then refund the deposit',
  'Apply the key deposit against the last invoice for Flat 3'
 ])assert.notEqual(parse(q).status,'prepare',q);
});
test('ambiguous identity and finance / owner gate',()=>{
 const d=seed();d.tenants.push({id:'dup',name:'Nandi Other'});
 assert.notEqual(parse('Give Nandi a rental discount of R75',d).status,'prepare');
 d.role='viewer';assert.notEqual(parse('Capture a deposit of R1500 for my test tenant',d).status,'prepare');
 d.role='manager';assert.notEqual(parse('Give Nandi Sample a rental discount of R75',d).status,'prepare');
 d.role='owner';d.workspace.modules=['property'];assert.notEqual(parse('Capture a deposit of R1500 for my test tenant',d).status,'prepare');
});
test('paired allocation reduces deposit and rental balance independently, not cash receipts',()=>{
 const entries=[
  {id:'r',kind:'rent',amount_cents:500000,effective_on:today},
  {id:'p',kind:'payment',amount_cents:-200000,effective_on:today},
  {id:'d',kind:'deposit',amount_cents:150000,effective_on:today},
  {id:'a',kind:'deposit_allocation',amount_cents:-10000,effective_on:today},
  {id:'c',kind:'credit',amount_cents:-10000,effective_on:today}
 ];
 assert.deepEqual(ledgerSummary(entries,today),{charged:500000,paid:200000,credited:10000,balance:290000,arrears:0,deposit:140000});
});
