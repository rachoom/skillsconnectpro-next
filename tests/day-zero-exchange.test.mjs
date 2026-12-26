import test from 'node:test';
import assert from 'node:assert/strict';
import {businessActivityDestination} from '../services/businessActivityNavigation.mjs';
import {requiresUsageLedger,monthlyLimitCents} from '../services/usagePolicy.mjs';

test('linked quote events reopen the correct organisation and request',()=>{
  for(const event_type of ['exchange_invite','exchange_invoice','exchange_review','exchange_decline','quote_recorded']){
    assert.equal(businessActivityDestination({event_type},{organisationId:'one & two',requestId:'123'}).href,
      '/business/workspace/requests/123?org=one%20%26%20two#request-quotes');
  }
});
test('the hosted ledger stays mandatory even with a local override',()=>{
  for (const env of ['production','preview']) assert.equal(requiresUsageLedger('development',env,'false'),true);
  assert.equal(requiresUsageLedger('production',undefined,'false'),true);
  assert.equal(requiresUsageLedger('development',undefined,'false'),false);
  assert.equal(requiresUsageLedger('development',undefined,undefined),true);
});
test('the monthly ceiling respects a pause and smaller budgets',()=>{
  for (const [raw, expected] of [[undefined,50000],['75000',50000],['0',0],['50',50],['-1',0],['oops',0],['2.1',0]])
    assert.equal(monthlyLimitCents(raw),expected);
});
