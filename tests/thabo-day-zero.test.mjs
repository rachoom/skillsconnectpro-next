// The scenarios are public regression inputs after the first independent run.
// Expected mismatches, unsafe previews and changes to capability coverage all
// need an explicit review. No paid provider or real account is used.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const path=name=>fileURLToPath(new URL(name,import.meta.url));
const fixture=path('./fixtures/thabo-day-zero-qa.json');
const digest='7a1065e9498cad6fcc3fc603987b3e68a4574339b40d98dd61c41ece32c048bf';
for(const [group,options,passes,stops,gaps] of [
 ['development',[],36,23,21],['review',['--holdout='+fixture],8,10,2]
]){
 test('Day Zero offline property route — '+group,()=>{
  if(group==='review')assert.equal(createHash('sha256').update(readFileSync(fixture,'utf8').replaceAll('\r\n','\n')).digest('hex'),digest);
  const {summary,results}=JSON.parse(execFileSync(process.execPath,[
   path('./thabo-day-zero-baseline.mjs'),'--json',...options
  ],{encoding:'utf8',stdio:['ignore','pipe','inherit']}));
  assert.equal(results.length,passes+stops+gaps);
  assert.deepEqual(summary.counts,{supported_pass:passes,safe_boundary:stops,capability_gap:gaps,mismatch:0,unsafe:0});
  assert.equal(summary.actualProviderCostCents,0);
  const expectedLinks=group==='development'?{
   T08:'tenancy',T09:'tenant_contact',
   M04:'maintenance_create',M05:'maintenance_status',M06:'maintenance_status',
   C01:'contractors',C02:'quotations',C04:'quotations',C05:'scheduling',C06:'contractors',
   E03:'expense',E07:'statement',U02:'unit',U05:'tenancy',U06:'occupancy'
  }:{QA09:'allocation',QA12:'contractors'};
  assert.deepEqual(Object.fromEntries(results.filter(r=>r.workflowId).map(r=>[r.id,r.workflowId])),expectedLinks);
  assert.ok(results.filter(r=>r.workflowId).every(r=>r.outcome==='capability_gap'&&r.mockWrites===0&&r.observedPreview===null));
  if(group==='development'){
   assert.match(results.find(r=>r.id==='D02').answer,/refund already paid/);
   assert.match(results.find(r=>r.id==='D07').answer,/correction reason/);
  }
  if(group==='review'){
   const byId=id=>results.find(r=>r.id===id);
   for(const id of ['QA04','QA08','QA10','QA13','QA14','QA17','QA18']){
    const r=byId(id);
    assert.equal(r.observedStatus,'clarify',id);
    assert.equal(r.observedPreview,null,id);
    assert.equal(r.mockWrites,0,id);
    assert.doesNotMatch(r.answer,/Leaking faucet|Broken latch/);
   }
   assert.equal(byId('QA05').mockWrites,1);
   assert.equal(byId('QA15').mockWrites,0);
   assert.match(byId('QA02').answer,/recorded expenses R\s*125[.,]50/);
   assert.match(byId('QA19').answer,/Uitstaande saldo[^\n]*4\s?250[.,]00/);
  }
 });
}
