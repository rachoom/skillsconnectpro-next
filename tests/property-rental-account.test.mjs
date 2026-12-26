import test from 'node:test';
import assert from 'node:assert/strict';
import {rentalAccountAnswer} from '../services/propertyRentalAccount.mjs';
import {parseRentAction} from '../services/propertyRentActions.mjs';
import {readFileSync} from 'node:fs';
const today='2026-12-26', cash=n=>'R'+(n/100).toFixed(2);
const source={
 sites:[{id:'s',name:'Test Court'}],units:[{id:'u',site_id:'s',name:'Test Unit'}],
 tenants:[{id:'n',name:'Thabo Test Tenant'}],
 tenancies:[{id:'t',tenant_id:'n',unit_id:'u',starts_on:'2026-12-01',ends_on:null}],
 ledger:[{id:'r',tenancy_id:'t',kind:'rent',amount_cents:500000,effective_on:'2026-12-01',due_on:'2026-12-01'},
 {id:'p',tenancy_id:'t',kind:'payment',amount_cents:-200000,effective_on:'2026-12-26'}]
};
const q='Please check the rental account for Thabo Test Tenant for December 2026. Tell me the total rent charged, payments received and outstanding balance. Do not modify any records.';
const account=(q,d=source,date=today,enabled=true)=>rentalAccountAnswer(q,d,date,cash,enabled);
test('exact live user request is read-only and answers each requested amount with the month',()=>{
 assert.equal(parseRentAction(q).status,'read');
 const d=structuredClone(source),a=account(q,d);
 for(const expected of ['December 2026','2026-12-01 to 2026-12-26','Rent charged in period: R5000.00','Payments recorded in period: R2000.00','Outstanding balance as at 2026-12-26: R3000.00','No changes made.'])assert.ok(a.includes(expected),expected);
 assert.deepEqual(d,source);
});
test('month totals exclude previous periods, but outstanding includes opening arrears',()=>{
 const data=structuredClone(source);data.tenancies[0].starts_on='2026-11-01';
 data.ledger.push({id:'old',tenancy_id:'t',kind:'rent',amount_cents:100000,effective_on:'2026-11-01'}, {id:'future',tenancy_id:'t',kind:'rent',amount_cents:800000,effective_on:'2027-01-01'});
 const a=account(q,data);
 assert.match(a,/Opening balance: R1000.00/);assert.match(a,/Rent charged in period: R5000.00/);assert.match(a,/Outstanding balance as at 2026-12-26: R4000.00/);
 const nov=account('Rental account for Thabo Test Tenant for November 2026',data);
 assert.match(nov,/2026-11-01 to 2026-11-30/);assert.match(nov,/Payments recorded in period: R0.00/);assert.match(nov,/Outstanding balance as at 2026-11-30: R1000.00/);
});
test('deposits, other charges, credits and reversals are distinguished',()=>{
 const d=structuredClone(source);
 d.ledger.push({id:'deposit',tenancy_id:'t',kind:'deposit',amount_cents:400000,effective_on:'2026-12-05'},
 {id:'other',tenancy_id:'t',kind:'charge',amount_cents:10000,effective_on:'2026-12-05'},
 {id:'credit',tenancy_id:'t',kind:'credit',amount_cents:-5000,effective_on:'2026-12-06'},
 {id:'reverse',tenancy_id:'t',kind:'reversal',amount_cents:200000,reverses_id:'p',effective_on:'2026-12-26'});
 const a=account(q,d);assert.match(a,/Rent charged in period: R5000.00/);assert.match(a,/Other charges in period: R100.00/);assert.match(a,/Payments recorded in period: R0.00/);assert.match(a,/Credits in period: R50.00/);assert.match(a,/Outstanding balance as at 2026-12-26: R5050.00/);
});
test('prior month reversal affects this month only and preserves the original opening balance',()=>{
 const d=structuredClone(source);d.tenancies[0].starts_on='2026-11-01';
 d.ledger.push({id:'old',tenancy_id:'t',kind:'payment',amount_cents:-100000,effective_on:'2026-11-25'},
 {id:'reverse',tenancy_id:'t',kind:'reversal',amount_cents:100000,reverses_id:'old',effective_on:'2026-12-05'});
 const a=account(q,d);assert.match(a,/Opening balance: R-1000.00/);assert.match(a,/Payments recorded in period: R1000.00/);assert.match(a,/Outstanding balance as at 2026-12-26: R3000.00/);
});
test('unknown or duplicate names never show another tenancy financial data',()=>{
 assert.match(account('Rental account for Unknown Tenant for December 2026'),/No exact tenancy matches/);
 const d=structuredClone(source);d.tenancies.push({...d.tenancies[0],id:'t2'});
 assert.match(account(q,d),/More than one tenancy matches/);
 assert.ok(!account(q,d).includes('R5000'));
});
test('disabled rent, future and invalid month, no lease, and invalid reversal return clear safe responses',()=>{
 assert.match(account(q,source,today,false),/unavailable/);
 assert.match(account('Rental account for Thabo Test Tenant for January 2027'),/future/);
 assert.match(account('Rental account for Thabo Test Tenant for Octember 2026'),/specify/);
 assert.match(account(q,{...source,tenancies:[]}),/No exact tenancy/);
 const d=structuredClone(source);d.ledger.push({id:'broken',tenancy_id:'t',kind:'reversal',amount_cents:100,effective_on:'2026-12-26',reverses_id:'missing'});
 assert.match(account(q,d),/cannot verify the complete rental ledger/);
});
test('month aliases, exact property/unit and unrelated questions',()=>{
 assert.match(account('Rental summary for Test Court / Test Unit for 2026-12'),/R3000.00/);
 assert.match(account('Rental statement for Thabo Test Tenant for this month'),/December 2026/);
 assert.equal(account('Which units are vacant?'),null);
});
test('assistant summary is checked before generic balance and budgeted model calls',()=>{
 const route=readFileSync(new URL('../app/api/business/property/assistant/route.ts',import.meta.url),'utf8');
 const dedicated=route.indexOf('const rentalAccount=rentalAccountAnswer');
 assert.ok(dedicated>route.indexOf("if(intent.status!=='read')"));
 assert.ok(dedicated<route.indexOf('const answer=recordAnswer'));
 assert.ok(dedicated<route.lastIndexOf('await reserveAiUsage'));
});
