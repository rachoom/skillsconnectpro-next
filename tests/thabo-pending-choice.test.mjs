import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pendingTenantChoice,resolvePendingTenantChoice} from '../services/thaboPendingChoice.mjs';
const command='Register a test tenant named Jason';
const now=100000;
test('explicit spoken or typed test choice resolves only a current same-organisation server suggestion',()=>{
 const p=pendingTenantChoice({reasonCode:'TENANT_TEST_SCOPE_REQUIRED',suggestedOperationCommand:command},'org-a',now);
 assert.equal(resolvePendingTenantChoice(p,'org-a','Yes, the test one please',now+1000),command);
 for(const q of ['yes','the real one','do not create the test tenant','yes the test one please and add a deposit','create tenant Jane'])assert.equal(resolvePendingTenantChoice(p,'org-a',q,now),null,q);
 assert.equal(resolvePendingTenantChoice(p,'org-b','test one',now),null);
 assert.equal(resolvePendingTenantChoice(p,'org-a','test one',p.expiresAt),null);
 assert.equal(resolvePendingTenantChoice(null,'org-a','test one',now),null);
 assert.equal(pendingTenantChoice({reasonCode:'TENANT_FORM_REQUIRED',suggestedOperationCommand:command},'org-a',now),null);
});
