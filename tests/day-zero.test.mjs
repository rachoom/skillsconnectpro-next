import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {portfolioOccupancy,recordAnswer,coverageWarning} from '../services/propertyAnswers.mjs';
import {interventions,pageOf,readById} from '../services/recordPages.mjs';
import {detectIntakeCategory} from '../services/marketplace/intakePolicy.js';
import {appNavigationFallback} from '../services/appNavigation.mjs';

const date='2026-12-22',now=Date.parse(date+'T12:00:00+02:00');
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('read all scoped rows even with a lower server limit or an exact multiple',async()=>{
  for(const n of [0,9999,10000,10001,50000]){
    const records=Array.from({length:n},(_,id)=>({id}));
    const result=await readById(()=>({
      order(column){assert.equal(column,'id');return this},
      limit(){return this},
      gt(column,value){assert.equal(column,'id');this.start=value+1;return this},
      get data(){const start=this.start??0;return records.slice(start,start+250)}
    }));
    assert.deepEqual(result.data,records);
  }
});
test('a failed page cannot be presented as a complete portfolio',async()=>{
  let attempt=0;
  const res=await readById(()=>({order(){return this},limit(){return this},gt(){return this},
    ...(++attempt===1?{data:[{id:1}]}:{error:new Error('offline')})}));
  assert.equal(res.data,null);
  assert.match(res.error.message,/offline/);
});
test('active tenant and physically occupied units override vacancies and exclude archived sites',()=>{
 const unit=id=>({id,site_id:'p'});
 const result=portfolioOccupancy({sites:[{id:'p'},{id:'archived',archived_at:date}],
  units:[{...unit('7'),occupancy_status:'occupied'},unit('8'),unit('9'),{id:'10',site_id:'archived'}],
  tenancies:[{unit_id:'8',starts_on:date},{unit_id:'9',starts_on:date,ends_on:'2026-12-21'}]},date);
 assert.deepEqual([...result.occupied],['7','8']);
 assert.deepEqual(result.units.filter(x=>!result.occupied.has(x.id)).map(x=>x.id),['9']);
});
test('lease and job deadlines, actions and 41st record',()=>{
 const data={date,now,rent:true,cash:n=>'R'+n/100,vacant:[],balances:['2026-12-21','2027-01-21','2027-01-22','2028-06-30'].map(lease_end=>({lease_end,tenant:'QA',unit:'U',balance:300000,arrears:300000})),
 requests:[{title:'Later',due_at:'2027-01-05'},{title:'No date'},{title:'Late',due_at:'2026-12-01'},{title:'Done',due_at:'2026-12-01',status:'closed'}].map(x=>({priority:'normal',status:'scheduled',...x}))};
 const ask=q=>recordAnswer(q,data);
 const answer=ask('Leases expiring in next 30 days');
 assert.match(answer,/2027-01-21/);assert.doesNotMatch(answer,/2027-01-22|2028|2026/);
 assert.match(ask('Overdue jobs'),/Late · normal/);assert.doesNotMatch(ask('Overdue jobs'),/Later|Done/);
 assert.match(ask('Overdue jobs'),/No deadline/);
 assert.match(ask('Create a maintenance request now'),/No changes made/);
 assert.match(ask('Outstanding balances'),/R3000/);
 assert.match(ask('Vacant units'),/No vacant/);
 assert.match(coverageWarning({maintenance:Array(41)}),/maintenance 41/);
 assert.equal(coverageWarning({maintenance:Array(40)}),'');
});
test('oldest unresolved disputes survive the queue and paid work stays accessible on later pages',()=>{
 const rows=Array.from({length:100},(_,id)=>({id,priority:'normal',status:'open',coordination:'self_managed',created_at:date}));
 rows.push(...['cancelled','closed','completed','disputed'].map(status=>({...rows[0],coordination:'assisted',status})));
 assert.deepEqual(interventions(rows,now).map(r=>r.status),['disputed']);
 assert.equal(pageOf(rows,3,15).rows[0].id,30);
 assert.equal(pageOf(rows,'invalid',15).page,1);
});
test('local tap requests stay in plumbing',()=>{
 for(const prompt of ['My kitchen tap is leaking in Brakpan','Umpompi wasekhishini uyavuza eBrakpan','Pompo ea ka ea kichineng ea lutla Brakpan'])
   assert.equal(detectIntakeCategory(prompt),'Plumbing');
 assert.equal(detectIntakeCategory('I need an electrician to repair a socket'),'Electrical');
});
test('document navigation retains the appropriate tools section',()=>{
 for(const [kind,target] of [['invoice','invoices'],['quote','quotes'],['job','jobs']])
  assert.equal(appNavigationFallback('/artisan-business/tools/'+kind+'/qa'),'/artisan-business/tools#'+target);
});
test('declines omit prices, provider dates use Johannesburg, and demo retains cents',()=>{
 assert.match(read('app/provider-opportunity/[token]/opportunity-response-form.tsx'),/declined' \? \{siteVisitFee:null,estimateMin:null,estimateMax:null\}/);
 assert.match(read('app/artisan-business/tools/page.tsx'),/Africa\/Johannesburg/);
 assert.match(read('app/business/demo/business-demo.tsx'),/maximumFractionDigits:2/);
});
