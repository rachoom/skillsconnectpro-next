import {test} from 'node:test';
import assert from 'node:assert/strict';
import {managedInstruction} from '../services/propertyThaboManaged.mjs';
import {seed,actual} from './fixtures/thabo-day-zero-dev.mjs';
const parse=(q,d=seed())=>managedInstruction(q,d,'2026-12-30');
test('nine exact real property instructions retain source fields',()=>{
 for(const [q,action,values] of [
 ['Add a real tenant called Maria','managed_tenant',{name:'Maria'}],
 ['Change Karabo Sample’s contact number to 010 000 1234','managed_phone',{tenantId:'u',phone:'010 000 1234'}],
 ['Add a real vacant unit named Flat 12 at Jade Court with rent R4500','managed_unit',{siteId:'p',name:'Flat 12',occupancyStatus:'vacant',rentCents:450000}],
 ['Mark Flat 2 vacant at Jade Court','managed_occupancy',{unitId:'b',occupancyStatus:'vacant'}],
 ['Create an urgent repair request for Nandi Sample about a burst pipe','managed_maintenance',{tenancyId:actual,title:'a burst pipe',priority:'urgent'}],
 ['Mark the leaking faucet at Jade Court as completed','managed_status',{requestId:'m',status:'completed'}],
 ['Set the priority of the leaking faucet to urgent','managed_priority',{requestId:'m',priority:'urgent'}],
 ['Record a real expense of R780 for security lights at Jade Court','managed_expense',{siteId:'p',description:'security lights',amountCents:78000}],
 ['Record agreed lease renewal for Nandi for another 12 months','managed_renewal',{tenancyId:actual,months:12}]
 ])assert.deepEqual(parse(q),{status:'prepare',action,values},q);
});
test('missing information, unexpected actions and ambiguous names do not become write proposals',()=>{
 for(const q of [
 'Add a real unit named Flat 12 at Jade Court',
 'Create a repair request for Nandi Sample about a burst pipe',
 'Record a real expense of R780 for security lights',
 'Renew Nandi’s lease for another 12 months',
 'Do not mark Flat 2 vacant at Jade Court',
 'Mark Flat 2 vacant at Jade Court and create a tenant',
 'Create an urgent repair request for Nandi about a burst pipe and send a message',
 'Add a real tenant called Maria and Jane',
 'Change Karabo Sample’s contact number to 010',
 'Record a real expense of R780.222 for security lights at Jade Court'
 ])assert.notEqual(parse(q).status,'prepare',q);
 const d=seed();d.tenants.push({id:'dupe',name:'Karabo Other'});
 assert.notEqual(parse('Change Karabo’s contact number to 010 000 1234',d).status,'prepare');
 d.role='manager';assert.notEqual(parse('Add a real tenant called Maria',d).status,'prepare');
});

test('utility and quotation actions require exact recorded target and matching price',()=>{
 const d=seed();d.workspace.modules.push('utilities');
 d.meters=[{id:'meter',unit_id:'c',kind:'water'}];
 d.readings=[{id:'reading',meter_id:'meter',reading_on:'2026-12-02',ledger_id:null}];
 d.quotes=[{id:'quote',request_id:'m',contractor_name:'Alpha Plumbing',currency:'ZAR',status:'submitted',amount:'725.00'}];
 assert.deepEqual(parse('Enter a water meter reading of 142 kL for Flat 3',d),{status:'prepare',action:'managed_reading',values:{meterId:'meter',tenancyId:actual,current:'142'}});
 assert.deepEqual(parse('Create the December 2026 water bill for Flat 3',d),{status:'prepare',action:'managed_bill',values:{readingId:'reading'}});
 assert.deepEqual(parse('Approve quote from Alpha Plumbing for Leaking faucet at Jade Court for R725',d),{status:'prepare',action:'managed_quote',values:{quoteId:'quote',amountCents:72500}});
 for(const q of ['Enter a water meter reading of 142 kWh for Flat 3','Enter a water meter reading of 142 kL for Flat 2','Create the December water bill for Flat 3','Approve quote from Alpha Plumbing for Leaking faucet at Jade Court for R850','Accept quote 12 for R850'])assert.notEqual(parse(q,d).status,'prepare',q);
 d.readings[0].ledger_id='posted';assert.notEqual(parse('Create the December 2026 water bill for Flat 3',d).status,'prepare');
});

test('a move requires exact agreed dates, destination and lease terms',()=>{
 const q='Record agreed move of Nandi Sample to Flat 2 at Jade Court on 2027-01-05 with rent R4500 due day 1 lease ends 2027-12-31';
 assert.deepEqual(parse(q),{status:'prepare',action:'managed_move',values:{tenancyId:actual,unitId:'b',startsOn:'2027-01-05',rentCents:450000,dueDay:1,leaseEndsOn:'2027-12-31'}});
 for(const s of ['Move Nandi Sample to Flat 2 from January 2027',q.replace('2027-01-05','2027-02-30'),q.replace('due day 1','due day 29'),q.replace('Flat 2','Flat 3')])assert.notEqual(parse(s).status,'prepare');
});
