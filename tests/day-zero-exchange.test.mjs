import test from 'node:test';
import assert from 'node:assert/strict';
import {businessActivityDestination} from '../services/businessActivityNavigation.mjs';

test('linked quote events reopen the correct organisation and request',()=>{
  for(const event_type of ['exchange_invite','exchange_invoice','exchange_review','exchange_decline','quote_recorded']){
    assert.equal(businessActivityDestination({event_type},{organisationId:'one & two',requestId:'123'}).href,
      '/business/workspace/requests/123?org=one%20%26%20two#request-quotes');
  }
});
