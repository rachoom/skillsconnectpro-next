import test from 'node:test';
import assert from 'node:assert/strict';
import { aiLimitNotice } from '../services/marketplace/aiLimitNotice.mjs';
import { detectIntakeCategory } from '../services/marketplace/intakePolicy.js';
test('customer session and photo limits are distinct',()=>{for(const reason of ['session_limit','photo_limit']){const notice=aiLimitNotice(reason);assert.equal(notice.code,reason);assert.equal(notice.customerLimit,true);assert.match(notice.error,/checklist/);}});
test('platform budget and technical failures are not customer limits',()=>{assert.equal(aiLimitNotice('monthly_budget').customerLimit,false);assert.equal(aiLimitNotice('monthly_budget').code,'monthly_budget');assert.equal(aiLimitNotice(undefined).code,'service_unavailable');assert.equal(aiLimitNotice('unknown').customerLimit,false);});
test('plumber request correctly selects Plumbing',()=>assert.equal(detectIntakeCategory('I need a plumber in Brakpan'),'Plumbing'));
