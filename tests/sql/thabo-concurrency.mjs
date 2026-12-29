// Local, disposable PostgreSQL only. Run in an isolated test directory with pg installed.
// The database must be empty of customer and usage data. Each run persists synthetic rows.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import pg from 'pg';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
assert.equal(process.env.THABO_DISPOSABLE_PG,'yes','Requires a disposable local test cluster');
const options={host:'127.0.0.1',port:56433,user:process.env.PGUSER||'agent',database:'postgres'};
const pool=new pg.Pool({...options,max:12});
const sql=async (q,p=[])=>(await pool.query(q,p)).rows;
const one=async (q,p=[])=>Object.values((await sql(q,p))[0])[0];
const [org,owner,viewer,site,unit,tenant,lease]=Array.from({length:7},()=>randomUUID());
async function asUser(q,params,user=owner){
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query('set local role authenticated');
  await c.query("select set_config('request.jwt.claim.sub',$1,true)",[user]);
  const r=await c.query('select public.'+q+' as result',params);
  await c.query('commit');return r.rows[0].result;
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
}
// Refuse to initialise anything except an empty, fresh local cluster.
// Run from the repository root. The small auth/storage substrate emulates
// Supabase dependencies. The business and AI functions are real migrations.
async function initialise(){
 const populated=await one("select exists(select from pg_class where relnamespace='public'::regnamespace) or exists(select from pg_namespace where nspname in ('auth','storage'))");
 assert.equal(populated,false,'A fresh disposable PostgreSQL cluster is required');
 const setup=`
CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role BYPASSRLS;
create schema auth; create schema storage;
create table public.projects(id uuid primary key);
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
grant usage on schema auth to authenticated;
`;
 const migrations=[
  '202610120001_add_ai_usage_budget_guard.sql',
  '202612100001_scoped_ai_test_allowance.sql',
  '202612150001_business_foundation.sql',
  '20261215203018_property_management.sql',
  '20261217180000_business_contractors_bookings.sql',
  '20261217181500_business_booking_indexes.sql',
  '20261218122513_business_marketplace_booking_recipient.sql',
  '20261218123000_pm_unit_occupancy.sql',
  '20261218184924_maintenance_initial_contractor_selection.sql',
  '20261218184947_maintenance_initial_contractor_pair.sql',
  '20261222230000_day_zero_business_integrity.sql',
  '202612260001_ai_router_actual_settlement.sql',
  '20261226080701_pm_tenant_identity_utility_opening.sql',
  '20261226081054_pm_financial_replay_conflicts.sql',
  '20261226090000_pm_active_context_guards.sql',
  '20261226162405_thabo_rent_actions.sql',
  '20261226164853_thabo_controlled_live_pilot.sql',
  '20261227153228_thabo_test_operations.sql',
  '20261228110000_property_ai_quality_entitlements.sql',
  '20261228120000_thabo_pilot_scope.sql',
  '20261229100000_thabo_owner_ledger_pilot.sql',
 ];
 await sql(setup);
 for(const name of migrations)await sql(readFileSync(resolve('supabase/migrations',name),'utf8'));
 for(const name of ['thabo-owner-ledger-pilot.sql','thabo-quality-entitlements-staging.sql','thabo-test-operations-staging.sql']){
  const results=await pool.query(readFileSync(resolve('tests/sql',name),'utf8'));
  console.log(name,results.flatMap(x=>x.rows));
 }
}
try{
 await initialise();
 assert.equal(await one('select exists(select from public.business_organisations) or exists(select from public.ai_usage_months)'),false);
 await sql("insert into auth.users(id,email) values ($1,'pilot@example.invalid'),($2,'viewer@example.invalid')",[owner,viewer]);
 await sql("insert into business_organisations(id,name) values($1,'Synthetic Pilot')",[org]);
 await sql("insert into business_memberships values($1,$2,'owner',default),($1,$3,'viewer',default)",[org,owner,viewer]);
 await sql("insert into pm_workspaces(organisation_id,slug,display_name) values($1,'pilot-lab','Synthetic PM')",[org]);
 await sql("insert into business_sites(id,organisation_id,name) values($1,$2,'Synthetic property')",[site,org]);
 await sql("insert into pm_units(id,organisation_id,site_id,name) values($1,$2,$3,'Test suite')",[unit,org,site]);
 await sql("insert into pm_tenants(id,organisation_id,name,status) values($1,$2,'Synthetic Example','active')",[tenant,org]);
 await sql("insert into pm_tenancies(id,organisation_id,unit_id,tenant_id,starts_on,rent_cents) values($1,$2,$3,$4,current_date-60,712345)",[lease,org,unit,tenant]);
 await sql("insert into pm_thabo_rent_pilot_grants(organisation_id,actor_id,test_tenant_name,enabled,expires_at) values($1,$2,'Synthetic Example',true,now()+interval '1 hour')",[org,owner]);
 const prepare=(r,p,who)=>asUser('pm_thabo_prepare_rent($1,$2,$3,$4)',[org,lease,r,p],who);
 const finish=(id,who)=>asUser('pm_thabo_finish_rent($1,$2,true)',[org,id],who);
 await assert.rejects(prepare(712345,0,viewer),/permission/i);
 await assert.rejects(prepare(712345,0),/rental pilot access is not enabled/i);
 await sql('update pm_thabo_rent_pilot_grants set test_tenancy_id=$1',[lease]);
 const preview=await prepare(712345,175029);
 const [otherUnit,otherTenant,otherLease]=Array.from({length:3},()=>randomUUID());
 await sql("insert into pm_units(id,organisation_id,site_id,name) values($1,$2,$3,'Second suite')",[otherUnit,org,site]);
 await sql("insert into pm_tenants(id,organisation_id,name,status) values($1,$2,'Synthetic Example','active')",[otherTenant,org]);
 await sql("insert into pm_tenancies(id,organisation_id,unit_id,tenant_id,starts_on,rent_cents) values($1,$2,$3,$4,current_date-60,712345)",[otherLease,org,otherUnit,otherTenant]);
 await assert.rejects(asUser('pm_thabo_prepare_rent($1,$2,$3,$4)',[org,otherLease,712345,0]),/designated test tenant/i);
 await sql('update pm_thabo_rent_pilot_grants set test_tenancy_id=$1',[otherLease]);
 await assert.rejects(finish(preview.id),/designated test tenant/i);
 await sql('update pm_thabo_rent_pilot_grants set test_tenancy_id=$1',[lease]);
 await sql("update pm_tenants set name='Second Example' where id=$1",[otherTenant]);
 console.log('PASS unbound, same-name tenancy and reassignment after preview');
 assert.equal(preview.balanceAfter,537316);
 assert.equal(await one('select count(*)::int from pm_ledger'),0);
 await assert.rejects(finish(preview.id,viewer),/permission/i);
 await assert.rejects(asUser('pm_thabo_finish_rent($1,$2,true)',[randomUUID(),preview.id]),/permission|enabled/i);
 const same=await Promise.all(Array.from({length:8},()=>finish(preview.id)));
 assert.equal(same.filter(x=>x.replayed).length,7);
 assert.ok(same.every(x=>x.balanceAfter===537316&&x.receiptId===same[0].receiptId));
 await assert.rejects(prepare(712345,0),/already recorded/i);
 await assert.rejects(prepare(0,175029),/matching receipt/i);
 const stale=await prepare(0,2741),expired=await prepare(0,9101);
 await sql("update pm_thabo_rent_actions set expires_at=now()-interval '1 minute' where id=$1",[expired.id]);
 await assert.rejects(finish(expired.id),/expired/i);
 await sql('update pm_thabo_rent_pilot_grants set enabled=false');
 await assert.rejects(finish(stale.id),/not enabled/i);
 await sql('update pm_thabo_rent_pilot_grants set enabled=true');
 const two=await Promise.all([prepare(0,1999),prepare(0,1999)]);
 const dup=await Promise.allSettled(two.map(x=>finish(x.id)));
 assert.equal(dup.filter(x=>x.status==='fulfilled').length,1);
 assert.match(dup.find(x=>x.status==='rejected').reason.message,/matching receipt/i);
 await assert.rejects(finish(stale.id),/ledger changed/i);
 assert.deepEqual(await sql('select kind,amount_cents::int as cents from pm_ledger order by amount_cents desc'),[{kind:'rent',cents:712345},{kind:'payment',cents:-1999},{kind:'payment',cents:-175029}]);
 assert.equal(await one('select sum(amount_cents)::int from pm_ledger'),535317);
 console.log('PASS exact balances, 8 concurrent confirmations, competing previews, stale, expired, revoked, viewer and wrong organisation');
 const op=await asUser("pm_thabo_prepare_operation($1,$2,'expense',$3)",[org,lease,{label:'Thabo Test Stopcock',amountCents:12345}]);
 const receipts=await Promise.all(Array.from({length:6},()=>asUser('pm_thabo_finish_operation($1,$2,true)',[org,op.id])));
 assert.equal(receipts.filter(x=>x.replayed).length,5);
 assert.deepEqual(await sql('select amount_cents::int as cents from pm_expenses'),[{cents:12345}]);
 console.log('PASS 6 expense confirmations, one R123.45 expense');
 const reserve=i=>one("select reserve_ai_usage($1,$2,'assistant_chat',false,30,3,86400,50000,250)",[(i+1).toString(16).padStart(64,'0'),(i+1).toString(16).padStart(64,'f')]);
 const reservations=await Promise.all(Array.from({length:208},(_,i)=>reserve(i)));
 assert.equal(reservations.filter(x=>x.allowed).length,200);
 assert.equal(reservations.filter(x=>x.reason==='monthly_budget').length,8);
 const id=reservations.find(x=>x.allowed).reservation_id;
 const settle=()=>one("select settle_ai_usage($1,17,2100,610,'test')",[id]);
 await Promise.all(Array.from({length:8},settle));
 assert.deepEqual(await sql('select reserved_cents,settled_cents from ai_usage_months'),[{reserved_cents:49750,settled_cents:17}]);
 assert.equal((await reserve(209)).reason,'monthly_budget');
 assert.equal(await one("select settle_ai_usage($1,1,1,1,'test')",[randomUUID()]),false);
 console.log('PASS simultaneous reservations R500 cap, repeated settlement and missing reservation');
}finally{await pool.end()}
