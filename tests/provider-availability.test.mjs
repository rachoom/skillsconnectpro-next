import test from 'node:test';import assert from 'node:assert/strict';
import {effectiveAvailability,availabilityUpdate} from '../services/marketplace/providerAvailabilityPolicy.js';
const now=Date.parse('2026-12-10T14:00:00Z'),base={emergency:false,planned:true};
test('timed pauses expire to neutral without pretending provider is available',()=>{const row=availabilityUpdate({...base,status:'unavailable',duration:'hour'},false,now);assert.equal(effectiveAvailability(row,now),'unavailable');assert.equal(effectiveAvailability(row,now+3600000),'unknown');});
test('today expires at South African midnight',()=>{const row=availabilityUpdate({...base,status:'available_today'},true,now);assert.equal(row.available_until,'2026-12-10T22:00:00.000Z');});
test('indefinite pause is limited to signed-in providers',()=>{assert.throws(()=>availabilityUpdate({...base,status:'unavailable',duration:'manual'},false,now));const row=availabilityUpdate({...base,status:'unavailable',duration:'manual'},true,now);assert.equal(row.available_until,null);assert.equal(effectiveAvailability(row,now+86400000),'unavailable');});
test('unrecognised status and nonboolean preferences are rejected',()=>{assert.throws(()=>availabilityUpdate({...base,status:'unknown'},true,now));assert.throws(()=>availabilityUpdate({...base,emergency:'yes',status:'available_now'},true,now));});
