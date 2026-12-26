import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=(path)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('new and existing rental units can select physical occupancy independent of a lease',()=>{
 const portal=read('app/business/property/property-portal.tsx');
 const form=read('app/business/property/unit-occupancy-editor.tsx');
 assert.match(portal,/C\('occupancyStatus','Occupancy status'/);
 assert.match(portal,/<UnitOccupancyEditor/);
 assert.match(portal,/jump\('pm-form-occupancy'\)/);
 assert.match(form,/Select a flat or unit/);
 assert.match(form,/sorted\.map\(u=><option/);
 assert.match(form,/action:'set_unit_occupancy'/);
 assert.match(form,/occupied/);assert.match(form,/vacant/);
});
test('occupied and vacant filters reflect stored physical state and live tenancy',()=>{
 const portal=read('app/business/property/property-portal.tsx');
 assert.match(portal,/portfolioOccupancy\(d,now\(\)\)/);
 const shared=read('services/propertyAnswers.mjs');
 assert.match(shared,/leaseOccupied=new Set/);
 assert.match(shared,/u\.occupancy_status==='occupied'\|\|leaseOccupied\.has\(u\.id\)/);
 assert.match(portal,/filter==='occupied'\?occupied\.has\(u\.id\):!occupied\.has\(u\.id\)/);
 assert.match(portal,/Occupancy rate/);
});
test('database restricts occupancy actions and protects active tenancies',()=>{
 const migration=read('supabase/migrations/20261218123000_pm_unit_occupancy.sql');
 assert.match(migration,/occupancy_status text not null default 'vacant'/);
 assert.match(migration,/check\(occupancy_status in \('vacant','occupied'\)\)/);
 assert.match(migration,/r not in \('owner','manager'\)/);
 assert.match(migration,/elsif p_action='set_unit_occupancy'/);
 assert.match(migration,/End the active tenancy before marking this unit vacant/);
 assert.match(migration,/where id=\(p->>'unitId'\)::uuid and organisation_id=p_org/);
 assert.match(migration,/update public\.pm_units set occupancy_status='vacant' where id=v_unit\.id/);
});
