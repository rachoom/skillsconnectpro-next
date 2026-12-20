import test from 'node:test';
import assert from 'node:assert/strict';
import {customerRecurringFields} from '../services/payments/customerRecurringFields.mjs';
const fixture={mode:'sandbox',user:{id:'customer-1',email:'test@example.com',name:'Test Customer'},plan:{code:'personal_gold_monthly',priceCents:6900},reference:'payment-1',baseUrl:'https://example.com',merchantId:'test-id',merchantKey:'test-key'};
test('monthly checkout uses agreed price and authenticated account',()=>{
 const f=customerRecurringFields(fixture);
 assert.equal(f.amount,'69.00');assert.equal(f.recurring_amount,'69.00');
 assert.equal(f.frequency,3);assert.equal(f.cycles,0);assert.equal(f.subscription_type,1);
 assert.equal(f.custom_str1,'customer-1');assert.equal(f.custom_str3,'customer_subscription');
 assert.equal(f.notify_url,'https://example.com/api/payments/payfast/itn');
});
test('reject live, anonymous, tampered prices and insecure URLs',()=>{
 for(const change of [{mode:'live'},{user:null},{plan:{code:'personal_gold_monthly',priceCents:1}},{plan:{code:'basic_30',priceCents:6900}},{baseUrl:'http://example.com'},{reference:''},{merchantKey:''}]) assert.throws(()=>customerRecurringFields({...fixture,...change}));
});
