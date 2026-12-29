import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePilotRentInstruction as parse,resolvePilotTenancy as resolve,rentProposalArgs,validateRentDraft,suggestRentCommand,rentPlanningInstruction} from '../services/propertyRentExecution.mjs';
const today='2026-12-27';
const data={tenants:[{id:'a',name:'Lebo Demo'},{id:'b',name:'Lebo Real'}],sites:[{id:'s',name:'Court'}],units:[{id:'u',name:'Flat 1',site_id:'s'},{id:'v',name:'Flat 2',site_id:'s'}],tenancies:[{id:'pilot',tenant_id:'a',unit_id:'u',starts_on:'2026-12-01',ends_on:today,rent_cents:500000},{id:'other',tenant_id:'b',unit_id:'v',starts_on:'2026-01-01',rent_cents:900000}]};
for(const [q,rent,receipt,target,expected=null] of [
 ["Please generate this month's rental charge for my test tenant",'lease',0,'my test tenant'],
 ["Thabo, create the agreed rent for Lebo Demo",'lease',0,'lebo demo'],
 ["Raise the monthly rent charge for our pilot tenant",'lease',0,'our pilot tenant'],
 ["Record a rental payment of R500 for my test tenant and show me the outstanding balance.",0,50000,'my test tenant'],
 ["Capture ZAR 245.05 as rent received for Lebo Demo today",0,24505,'lebo demo'],
 ["Log a receipt of 500 rand for the tenant in Flat 1",0,50000,'the tenant in flat 1'],
 ["Generate this month's rent, record R1,000 received and show me the remaining outstanding balance for my test tenant.",'lease',100000,'my test tenant'],
 ["Generate R5,000 rent, record R2,000 received and see R3,000 outstanding. For Lebo Demo",500000,200000,'lebo demo',300000],
 ["Create R5000 rent and log R1,000 received for Court / Flat 1",500000,100000,'court / flat 1'],
 ["Record a receipt of R10.01 for my test tenant and then give me the updated balance",0,1001,'my test tenant']
])test('compositional action: '+q,()=>assert.deepEqual(parse(q),{status:'action',rent,receipt,target,expected}));
for(const q of [
 'Do not record R500 received for my test tenant','Record R500 received for my test tenant if the bank confirms',
 'Record R500 received for my test tenant then email them','Record R500 received for my test tenant and reverse the rent',
 'Record R500 received for my test tenant yesterday','Generate last month’s rent for my test tenant',
 'Record R-500 received for my test tenant','Record R500.999 received for my test tenant',
 'Record R10,00 received for my test tenant','Record R500 received for my test tenant or Lebo Real',
 'Record R500 received for my test tenant and record R700 received for Lebo Real',
 'Record R500 received for my test tenant and R250 received for another tenant',
 'Generate rent for my test tenant','Record R0 received for my test tenant','Record USD 500 received for my test tenant',
 'Record R500 received for my test tenant on 2026-12-25','How can I record R500 received for my test tenant?'
])test('no automatic proposal: '+q,()=>assert.notEqual(parse(q).status,'action'));
for(const q of ['Which units are unoccupied?','Who is behind on rent?','Show payments recorded this month','Ke bo-mang ba kolotang rente?'])test('read unaffected: '+q,()=>assert.equal(parse(q).status,'read'));
test('designated alias, exact name and qualified unit, without the model selecting an identifier',()=>{
 for(const target of ['my test tenant','our designated pilot tenant','Lebo Demo','the tenant in Flat 1','Court / Flat 1'])assert.equal(resolve(data,target,today,'pilot').id,'pilot');
 assert.match(resolve(data,'Lebo',today,'pilot').error,/More than one/);
 assert.equal(resolve({...data,tenancies:data.tenancies.slice(0,1)},'Lebo',today,'pilot').id,'pilot');
 assert.match(resolve(data,'Lebo Real',today,'pilot').error,/restricted/);
 assert.match(resolve(data,'Flat 2',today,'pilot').error,/restricted/);
 assert.match(resolve(data,'my test tenant','2026-12-28','pilot').error,/not active/);
 assert.match(resolve(data,'my test tenant',today,'missing').error,/not available/);
});
test('lease amount comes from records; refuse different or absent amount',()=>{
 assert.deepEqual(rentProposalArgs(parse("Generate this month's rent and record R500 received for my test tenant"),data,today,'pilot'),{id:'pilot',rent:500000,receipt:50000,expected:null});
 assert.match(rentProposalArgs(parse('Generate R5001 rent for my test tenant'),data,today,'pilot').error,/differs/);
 assert.match(rentProposalArgs(parse("Generate this month's rent for my test tenant"),{...data,tenancies:[{...data.tenancies[0],rent_cents:null}]},today,'pilot').error,/verified/);
});
const q="Could you put today's R500 rent payment against my test tenant?";
const draft={status:'action',rent:0,receipt:50000,expected:null,target:'my test tenant'};
test('unfamiliar language only produces a validated restatement, not executable model authority',()=>{
 assert.equal(parse(q).status,'plan');
 const r=validateRentDraft(JSON.stringify(draft),q);assert.equal(r.status,'suggest');
 assert.deepEqual(parse(suggestRentCommand(r.draft)),parse('Record R500 received for my test tenant'));
 assert.match(rentPlanningInstruction(),/No other operations, no writes/);
 for(const bad of [{...draft,receipt:50001},{...draft,target:'Lebo Real'},{...draft,rent:50000,receipt:0},{...draft,tenantId:'pilot'},{...draft,expected:0},{...draft,status:'complete'}])assert.equal(validateRentDraft(JSON.stringify(bad),q).status,'clarify');
});
test('model cannot discard an extra amount or date or invent permission',()=>{
 for(const text of [q+' And R10',q+' yesterday',q+' and send a message',q+' if received',q+' or Lebo Real'])assert.equal(validateRentDraft(JSON.stringify(draft),text).status,'clarify');
});

for(const [question,receipt,target] of [
 ['My test tenant has just given me R125.75 towards their rent. Please update their account.',12575,'my test tenant'],
 ['Busi made R500 monthly rental payment. Update her account.',50000,'busi'],
 ['Tawanda made R500 monthly rental payment. Update her account.',50000,'tawanda'],
 ['Busi Manqele paid me R1,000.50 today. Update her account.',100050,'busi manqele'],
 ['Thabo Test Tenant has just paid me R73.50 towards their rent.',7350,'thabo test tenant']
])test('natural receipt prepares one exact preview: '+question,()=>{
 assert.deepEqual(parse(question),{status:'action',rent:0,receipt,target,expected:null});
});
for(const q of [
 'My test tenant has just given me R-125.75 towards their rent. Please update their account.',
 'My test tenant has just given me R125.75 yesterday towards their rent. Please update their account.',
 'My test tenant has just given me R125.75 if the bank confirms. Please update their account.',
 'My test tenant has just given me R125.75 and Busi gave me R500. Update their accounts.',
 'Busi made R500 monthly rental payment. Do not update her account.',
 'Busi made R500 monthly rental payment and Tawanda made R250 monthly rental payment.'
])test('unsafe or multi-tenant natural receipt never previews: '+q,()=>assert.notEqual(parse(q).status,'action'));
test('tenant directory without lease offers accurate tenancy setup guidance, not a false pilot restriction',()=>{
 const unlinked={...data,tenants:[...data.tenants,{id:'busi-1',name:'Busi Manqele'},{id:'busi-2',name:'Busi Manqele'},{id:'tawanda',name:'Tawanda Khellah'}]};
 assert.match(resolve(unlinked,'Busi',today,'pilot',true).error,/none is linked to a tenancy/i);
 assert.match(resolve(unlinked,'Tawanda',today,'pilot',true).error,/no linked tenancy/i);
 assert.doesNotMatch(resolve(unlinked,'Busi',today,'pilot',true).error,/limited to the designated test tenant/i);
 const linked={...unlinked,tenancies:[...data.tenancies,{id:'tawanda-lease',tenant_id:'tawanda',unit_id:'v',starts_on:'2026-12-01',rent_cents:125000}]};
 assert.equal(resolve(linked,'Tawanda',today,'pilot',true).id,'tawanda-lease');
 assert.match(resolve(linked,'Tawanda',today,'pilot',false).error,/restricted/i);
});

for(const [question,receipt,target] of [
 ['Busi payed R500 monthly rental',50000,'busi'],
 ['Tawanda payed R500 monthly rental',50000,'tawanda'],
 ['Busi paid R500 monthly rental',50000,'busi'],
 ['Tawanda has paid R91.35 for her rent',9135,'tawanda'],
 ['My test tenant payed R125.75 monthly rental today.',12575,'my test tenant'],
 ['Busi has just paid R137,42 monthly rental',13742,'busi']
])test('human test: natural rental receipt with informal spelling - '+question,()=>{
 assert.deepEqual(parse(question),{status:'action',rent:0,receipt,target,expected:null});
});
for(const question of [
 'Did Busi payed R500 monthly rental?',
 'Has Busi paid R500 monthly rental?',
 'Tawanda payed R500 monthly rental yesterday',
 'Tawanda payed R500 monthly rental if the bank confirms',
 'Busi payed R500 monthly rental and Tawanda payed R250 monthly rental',
 'Busi payed R500 monthly rental or Tawanda',
 'Busi payed R-500 monthly rental',
 'Busi payed R500 monthly rental. Do not record this',
 'Busi will pay R500 monthly rental',
 'Busi payed R500 monthly rental and then reverse it'
])test('human test: cannot create an action from unsafe or read-only payment wording - '+question,()=>{
 assert.notEqual(parse(question).status,'action');
});
