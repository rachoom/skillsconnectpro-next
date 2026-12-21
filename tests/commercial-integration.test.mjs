import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('sandbox payment routes refuse live and check both database endpoints',()=>{
 const gate=read('services/payments/commercialSandbox.ts');
 assert.match(gate,/VERCEL_ENV!=='preview'/);assert.match(gate,/config\.mode!=='sandbox'/);
 assert.match(gate,/new URL\(adminUrl\)\.hostname/);
 const checkout=read('app/api/payments/payfast/commercial-checkout/route.ts');
 assert.match(checkout,/getAuthenticatedAccount/);assert.match(checkout,/m\.data\?\.role!=='owner'/);
 const itn=read('app/api/payments/payfast/commercial-itn/route.ts');
 assert.match(itn,/secureEqualHex/);assert.match(itn,/config\.validateUrl/);assert.match(itn,/scp_apply_recurring_sandbox_payment/);
});
test('budget requests cannot change the budget and protected quotas resolve server entitlement',()=>{
 const api=read('app/api/provider-admin/ai-budget/route.ts');
 assert.match(api,/requireProviderAdmin/);assert.match(api,/scp_ai_budget_requests'\)\.insert/);
 assert.doesNotMatch(api,/ai_usage_months'\)\.update/);
 const photo=read('app/api/assistant/commercial-image/route.ts');
 assert.match(photo,/resolveCommercialEntitlement/);assert.match(photo,/commercialPhotoUsage\(entitlement\.accountId,entitlement\.planCode\)/);
 assert.match(photo,/markAiAttempt/);assert.match(photo,/settleAiUsage/);
});
