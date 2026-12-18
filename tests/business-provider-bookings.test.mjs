import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normaliseBusinessProviderId,businessProviderDirectoryHref,businessProviderBookingHref,validBusinessBookingWindow,providerName} from '../services/businessProviderBooking.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('business directory keeps the organisation and maintenance request, never redirects to consumer intake',()=>{
 assert.equal(businessProviderDirectoryHref('org','req'),'/business/workspace/providers?org=org&request=req');
 assert.equal(businessProviderBookingHref('org',12,'req'),'/business/workspace/providers/12?org=org&request=req');
 assert.match(read('components/ControlledProviderDirectory.tsx'),/businessContext\?businessProviderBookingHref/);
 assert.match(read('app/business/workspace/workspace.tsx'),/businessProviderDirectoryHref\(orgId\)/);
});
test('strict provider ID and visit window validation',()=>{
 for(const bad of [0,-1,1.1,'12.0','2e3',null,'abc',2147483648])assert.equal(normaliseBusinessProviderId(bad),null);
 assert.equal(normaliseBusinessProviderId('12'),12);assert.equal(providerName({name:'',first_name:'A',last_name:'B'}),'A B');
 const now=Date.now();assert.equal(validBusinessBookingWindow(now+3600000,now+7200000,now),true);assert.equal(validBusinessBookingWindow(now+3600000,now+26*3600000,now),false);
});
test('external invitation is named, role scoped, confirmed, rate limited and never exposes the phone',()=>{
 const api=read('app/api/business/provider-bookings/route.ts');
 for(const key of ["b.confirmSend!==true","'owner','manager','coordinator'","eq('organisation_id',org)","eq('status','active')","eq('approval_status','approved')","reserveProviderSendBudget(providerId)","withMarketplaceLease(","providerAutoSendApplies(","sendMetaWhatsAppTemplate(","response_token_hash:hash","business/booking/"])assert.ok(api.includes(key),key);
 assert.doesNotMatch(api,/wa\.me|manualUrl|dispatchProviderInvitations|createProviderInvitations/);
 assert.match(read('app/business/booking/[token]/page.tsx'),/marketplace_provider_name/);
 assert.match(read('app/api/business/bookings/route.ts'),/existing\.data\.marketplace_provider_id/);
});

test('business invitations use the supported dispatch lease key and keep failure stages distinct',()=>{
 const api=read('app/api/business/provider-bookings/route.ts');
 assert.ok(api.includes("withMarketplaceLease('invitations:'+req"));
 assert.doesNotMatch(api,/withMarketplaceLease\('business_booking:/);
 assert.match(api,/v\.toLowerCase\(\)/);
 assert.match(api,/phase='lease'/);
 assert.match(api,/phase='dispatch_budget'/);
 assert.match(api,/deliveryAttempted=true/);
 assert.match(api,/No WhatsApp invitation was sent/);
});
