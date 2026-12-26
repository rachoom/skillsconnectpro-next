import test from 'node:test';import assert from 'node:assert/strict';import {toCents,ledgerSummary,portfolioOutstanding,csvCell,parsePropertyCsv} from '../services/propertyFinance.js';
const e=(id,kind,amount,extra={})=>({id,kind,amount_cents:amount,effective_on:'2026-12-01',due_on:'2026-12-01',...extra});
test('property amounts use cents and reject fractional cents or unsafe values',()=>{assert.equal(toCents('1234.09'),123409);assert.equal(toCents('0.10'),10);for(const x of ['1.001','-1','Infinity','1e6','9007199254740992'])assert.throws(()=>toCents(x));});
test('partial rent, credit, deposit and overpayment remain distinct',()=>{const rows=[e('r','rent',500000),e('p','payment',-200000),e('c','credit',-50000),e('d','deposit',500000)];assert.deepEqual(ledgerSummary(rows,'2026-12-15'),{charged:500000,paid:200000,credited:50000,balance:250000,arrears:250000,deposit:500000});assert.equal(ledgerSummary([...rows,e('p2','payment',-300000)]).balance,-50000);});
test('reversals preserve payment and deposit accounting categories',()=>{const rows=[e('r','rent',500000),e('p','payment',-200000),e('d','deposit',500000),e('pr','reversal',200000,{reverses_id:'p'}),e('dr','reversal',-500000,{reverses_id:'d'})];const s=ledgerSummary(rows);assert.equal(s.balance,500000);assert.equal(s.paid,0);assert.equal(s.deposit,0);});
test('future and today charges are not overdue; future payments excluded',()=>{const rows=[e('r','rent',500000,{due_on:'2026-12-15'}),e('p','payment',-200000,{effective_on:'2027-01-01'})];const s=ledgerSummary(rows,'2026-12-15');assert.equal(s.arrears,0);assert.equal(s.paid,0);});
test('CSV export neutralises formula cells and import handles quoted addresses',()=>{assert.equal(csvCell('=SUM(A1)'),`"'=SUM(A1)"`);const rows=parsePropertyCsv('property,unit,rent,address\r\nExample,1,5000,"12 Street, Town"\r\n');assert.equal(rows[0].address,'12 Street, Town');assert.throws(()=>parsePropertyCsv('property,unit,rent\nA,1,"5000'));assert.throws(()=>parsePropertyCsv('property,property,unit,rent\nA,B,1,5000'));});

test('portfolio debts cannot be hidden by another tenancy advance',()=>{
 const rows=[e('r','rent',500000,{tenancy_id:'A'}),e('p','payment',-500000,{tenancy_id:'B'})];
 assert.deepEqual(portfolioOutstanding(rows,'2026-12-26'),{balance:500000,arrears:500000});
});
test('reversing a charge not yet due never reduces older arrears',()=>{
 const rows=[e('r','rent',500000),e('f','rent',300000,{due_on:'2027-01-01'}),e('fr','reversal',-300000,{reverses_id:'f',due_on:null,effective_on:'2026-12-26'})];
 assert.equal(ledgerSummary(rows,'2026-12-26').arrears,500000);
});
test('same-day reversal of a rent payment restores arrears immediately',()=>{
 const rows=[e('r','rent',500000),e('p','payment',-200000),e('pr','reversal',200000,{reverses_id:'p',due_on:null,effective_on:'2026-12-26'})];
 assert.equal(ledgerSummary(rows,'2026-12-26').arrears,500000);
});
