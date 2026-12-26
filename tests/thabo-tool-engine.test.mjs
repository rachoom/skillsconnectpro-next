import test from 'node:test';
import assert from 'node:assert/strict';
import {executeToolPlan,validateToolPlan,MAX_THABO_CALLS} from '../services/thaboToolEngine.mjs';
import {propertyToolRegistry as tools,propertyPlanningInstruction} from '../services/propertyThaboTools.mjs';
import {selectAiRoute,GOOGLE_MODELS,withRoutingBudget} from '../services/aiModelRouter.mjs';
import {readFileSync} from 'node:fs';
const today='2026-12-26';
const context=()=>({today,now:Date.parse(today+'T12:00:00+02:00'),data:{
 role:'owner',workspace:{modules:['property','rent','expenses']},
 sites:[{id:'s1',name:'Maple Court'},{id:'s2',name:'Cedar Place'}],
 units:[{id:'u1',site_id:'s1',name:'Unit 1'},{id:'u2',site_id:'s1',name:'Unit 2'},{id:'u3',site_id:'s2',name:'Unit 1'}],
 tenants:[{id:'n1',name:'Example Tenant'},{id:'n2',name:'Another Tenant'}],
 tenancies:[{id:'t1',unit_id:'u1',tenant_id:'n1',starts_on:'2026-11-01',lease_ends_on:'2027-01-15'},{id:'t2',unit_id:'u3',tenant_id:'n2',starts_on:'2026-11-01',lease_ends_on:'2027-03-01'}],
 ledger:[
 {id:'r0',tenancy_id:'t1',kind:'rent',amount_cents:500000,effective_on:'2026-11-01',due_on:'2026-11-01'},
 {id:'p0',tenancy_id:'t1',kind:'payment',amount_cents:-400000,effective_on:'2026-11-20'},
 {id:'r1',tenancy_id:'t1',kind:'rent',amount_cents:500000,effective_on:'2026-12-01',due_on:'2026-12-01'},
 {id:'p1',tenancy_id:'t1',kind:'payment',amount_cents:-200000,effective_on:'2026-12-20'},
 {id:'dp',tenancy_id:'t1',kind:'deposit',amount_cents:100000,effective_on:'2026-12-20'},
 {id:'r2',tenancy_id:'t2',kind:'rent',amount_cents:300000,effective_on:'2026-12-01',due_on:'2026-12-01'},
 {id:'p2',tenancy_id:'t2',kind:'payment',amount_cents:-350000,effective_on:'2026-12-20'},
 {id:'f',tenancy_id:'t1',kind:'rent',amount_cents:999000,effective_on:'2027-01-01',due_on:'2027-01-01'}
 ],
 expenses:[{id:'e1',site_id:'s1',effective_on:'2026-12-12',amount_cents:50000},{id:'e2',site_id:'s2',effective_on:'2026-12-13',amount_cents:20000,voided_at:'2026-12-15'}],
 requests:[{id:'j1',site_id:'s1',title:'Repair tap',priority:'urgent',status:'open',due_at:'2026-12-20T00:00:00Z'},{id:'j2',site_id:'s2',title:'Door',priority:'planned',status:'open',due_at:null},{id:'j3',site_id:'s1',title:'Closed',priority:'planned',status:'completed'}]
}});
const plan=(...calls)=>JSON.stringify({status:'plan',calls});
const call=(tool,args={})=>({tool,args});
const run=(calls,c=context())=>executeToolPlan(plan(...calls),tools,c);
const cash=n=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(n/100);
test('unfamiliar compound request represented by model plan executes multiple reusable capabilities with no mutations',()=>{
 const ctx=context(),original=structuredClone(ctx);
 const result=run([call('portfolio_financials',{startMonth:'2026-11',endMonth:'2026-12',groupBy:'month'}),call('occupancy'),call('maintenance',{status:'overdue'}),call('lease_expiry',{days:30,direction:'upcoming'})],ctx);
 assert.equal(result.status,'complete');
 assert.deepEqual(ctx,original);assert.equal(result.tools.length,4);
 for(const s of ['2026-11-01 to 2026-12-26','2 occupied; 1 vacant; 3 total units','1 overdue with deadlines; 1 open without recorded deadline','Example Tenant · Maple Court / Unit 1','No changes made.'])assert.ok(result.answer.includes(s),s);
});
test('single exact tenant report uses the same tested calculator',()=>{
 const result=run([call('rental_account',{target:'Example Tenant',month:'2026-12'})]);
 assert.equal(result.status,'complete');
 for(const s of ['Opening balance: '+cash(100000),'Rent charged in period: '+cash(500000),'Payments recorded in period: '+cash(200000),'Outstanding balance as at 2026-12-26: '+cash(400000)])assert.ok(result.answer.includes(s),s);
});
test('aggregate property report distinguishes deposits, prior periods, future charges and credits',()=>{
 const r=run([call('portfolio_financials',{startMonth:'2026-12',endMonth:'2026-12',groupBy:'property'})]);
 assert.equal(r.status,'complete');
 for(const s of ['rent '+cash(800000),'recorded payments '+cash(550000),'recorded expenses '+cash(50000),'payments less expenses '+cash(500000),'opening outstanding '+cash(100000),'closing outstanding '+cash(400000),'not profit'])assert.ok(r.answer.includes(s),s);
});
test('exact property scope excludes other property and names',()=>{
 const r=run([call('occupancy',{property:'Maple Court'}),call('maintenance',{status:'all',property:'Maple Court'})]);
 assert.equal(r.status,'complete');assert.ok(!r.answer.includes('Cedar Place'));assert.ok(!r.answer.includes('Door'));
 assert.match(r.answer,/1 occupied; 1 vacant; 2 total/);
});
test('ambiguous targets need clarification and never expose an arbitrary tenancy',()=>{
 const c=context();c.data.tenants[1].name='Example Tenant';
 const r=run([call('rental_account',{target:'Example Tenant',month:'2026-12'})],c);
 assert.equal(r.status,'partial');assert.match(r.answer,/More than one tenancy/);assert.ok(!r.answer.includes(cash(500000)));
 const p=run([call('occupancy',{property:'Missing'})],c);assert.equal(p.status,'partial');
});
test('finance tool denied to viewer or disabled rent; all calls authorised before execution',()=>{
 for(const c of [context(),context()]){
  c.data.role='viewer';const r=run([call('occupancy'),call('arrears')],c);
  assert.equal(r.status,'denied');assert.equal(r.tools.length,0);assert.ok(!r.answer.includes('Maple Court'));
 }
 const c=context();c.data.workspace.modules=['property'];assert.equal(run([call('rental_account',{target:'Example Tenant',month:'2026-12'})],c).status,'denied');
 c.data.role='owner';assert.equal(run([call('occupancy')],c).status,'complete');
});
test('disabled expense module does not silently report zero expenses as verified',()=>{
 const c=context();c.data.workspace.modules=['property','rent'];const r=run([call('portfolio_financials',{startMonth:'2026-12',endMonth:'2026-12',groupBy:'property'})],c);
 assert.equal(r.status,'complete');assert.match(r.answer,/Expenses module not enabled/);assert.ok(!r.answer.includes('recorded expenses '+cash(0)));
});
test('future, reversed and too long periods fail closed; historical occupancy is not accepted',()=>{
 for(const a of [{startMonth:'2027-01',endMonth:'2027-01',groupBy:'month'},{startMonth:'2026-12',endMonth:'2026-11',groupBy:'month'},{startMonth:'2025-01',endMonth:'2026-12',groupBy:'month'}])assert.equal(run([call('portfolio_financials',a)]).status,'partial');
 assert.equal(run([call('occupancy',{month:'2026-11'})]).status,'invalid');
});
test('all model-supplied scope/amounts and write attempts are rejected, no arbitrary action',()=>{
 const bad=[
  plan(call('execute_sql',{sql:'DELETE FROM pm_ledger'})),plan(call('record_payment',{amount:100})),
  plan(call('constructor')),plan(call('__proto__')),plan(call('arrears',{organisationId:'another'})),
  plan(call('rental_account',{target:'Example Tenant',month:'2026-12',amount:0})),
  plan(call('lease_expiry',{days:100000,direction:'upcoming'})),plan(call('maintenance',{status:'delete'})),
  plan(call('occupancy'),call('occupancy')),plan(...Array.from({length:MAX_THABO_CALLS+1},(_,i)=>call('occupancy',{property:String(i)}))),
  'not JSON',JSON.stringify({status:'plan',calls:[],answer:'R1 million'}),JSON.stringify({status:'unsupported',calls:[call('arrears')]}),
  JSON.stringify({status:'plan',calls:[{tool:'occupancy',args:[],result:'fake'}]}),plan(call('occupancy',{property:123}))
 ];
 for(const raw of bad){const result=executeToolPlan(raw,tools,context());assert.equal(result.status,'invalid',raw);assert.equal(result.tools.length,0);}
});
test('clarification and unsupported requests return fixed messages, not model claims',()=>{
 for(const status of ['clarify','unsupported']){
  const r=executeToolPlan(JSON.stringify({status,calls:[]}),tools,context());assert.equal(r.status,status);assert.match(r.answer,/No changes made/);
 }
 assert.equal(executeToolPlan(JSON.stringify({status:'unsupported',calls:[],answer:'Successfully paid'}),tools,context()).status,'invalid');
});
test('missing ledger relation or reversal fails instead of inventing a zero balance; partial results explicitly marked',()=>{
 const c=context();c.data.ledger.push({id:'bad',tenancy_id:'t1',kind:'reversal',amount_cents:10,effective_on:'2026-12-21',reverses_id:'missing'});
 const r=run([call('arrears'),call('occupancy')],c);assert.equal(r.status,'partial');assert.equal(r.tools[0].status,'unavailable');assert.equal(r.tools[1].status,'ok');assert.match(r.answer,/could not verify/);
});
test('model only gets catalogue, user question, current date; routing bounded and no second call',()=>{
 const prompt=propertyPlanningInstruction(today);
 assert.match(prompt,/up to four distinct tools/);assert.match(prompt,/Never output figures/);assert.ok(!prompt.includes('Example Tenant'));
 const simple=selectAiRoute('property_plan',{text:'Who owes us money?'}),complex=selectAiRoute('property_plan',{text:'Compare expenses and income across properties'});
 assert.equal(simple.model,GOOGLE_MODELS.standard);assert.equal(complex.model,GOOGLE_MODELS.reasoning);
 assert.ok(simple.maxOutputTokens<=1000&&complex.maxOutputTokens<=1000);assert.ok(withRoutingBudget({reserveCents:30},simple).reserveCents>=30);
 const route=readFileSync(new URL('../app/api/business/property/assistant/route.ts',import.meta.url),'utf8');
 assert.match(route,/THABO_TOOL_ENGINE_ENABLED==='true'&&process.env.VERCEL_ENV==='preview'/);
 const newPath=route.slice(route.indexOf('if(engineEnabled&&!simpleRecordQuestion'),route.indexOf('const {units,occupied}'));
 assert.equal([...newPath.matchAll(/\.generateContent\(/g)].length,1);
 assert.match(newPath,/contents:q,config:/);assert.match(newPath,/accountId:user.id/);assert.match(newPath,/if\(!reservation\)return/);
 assert.match(newPath,/await settleAiUsage\(reservation,model,\{\},true\)/);
 assert.ok(!newPath.includes('snapshot'));assert.ok(!newPath.includes('pm_thabo_prepare_rent'));
});
