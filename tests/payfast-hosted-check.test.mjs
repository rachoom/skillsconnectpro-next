// One isolated hosted checkout probe on the QA branch. Never confirm payment,
// follow a redirect, create a local contract or print response bodies or credentials.
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import {commercialPlans} from '../services/intelligence/commercialPolicy.mjs';
const e=process.env;
const enabled=e.VERCEL_ENV==='preview'&&e.VERCEL_GIT_COMMIT_REF==='test/payfast-sandbox-readiness-20261223'&&e.PAYFAST_MODE==='sandbox';
test('hosted sandbox accepts an isolated checkout form',{skip:!enabled,timeout:25000},async t=>{
  const {outputText}=ts.transpileModule(readFileSync(new URL('../services/payments/payfast.ts',import.meta.url),'utf8'),
    {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  const pf={};
  vm.runInNewContext(outputText,{exports:pf,URL,URLSearchParams,process:{env:e},require:createRequire(import.meta.url)});
  const cfg=pf.getPayfastConfig();
  if(cfg.mode!=='sandbox'||cfg.processUrl!=='https://sandbox.payfast.co.za/eng/process')throw Error('Sandbox required');
  if(!/^[a-z0-9.-]+\.vercel\.app$/.test(e.VERCEL_URL))throw Error('Preview URL required');
  const base='https://'+e.VERCEL_URL;
  const amount=(commercialPlans.find(p=>p.code==='personal_gold_monthly').priceCents/100).toFixed(2);
  const fields=pf.normalisePayfastFields({merchant_id:cfg.merchantId,merchant_key:cfg.merchantKey,
    return_url:base+'/commercial-subscriptions?returned=1',cancel_url:base+'/commercial-subscriptions?cancelled=1',
    notify_url:base+'/api/payments/payfast/commercial-itn',
    name_first:'Synthetic',name_last:'QA',email_address:'qa@example.invalid',m_payment_id:randomUUID(),
    amount,item_name:'SCP personal gold monthly',item_description:'Monthly sandbox subscription',
    custom_str1:randomUUID(),custom_str2:'personal_gold_monthly',custom_str3:'commercial_sandbox',
    subscription_type:1,recurring_amount:amount,frequency:3,cycles:0});
  const body=new URLSearchParams({...fields,signature:pf.payfastSignature(fields,cfg.passphrase)});
  const response=await fetch(cfg.processUrl,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body,
    redirect:'manual',signal:AbortSignal.timeout(15000)});
  const loc=response.headers.get('location');
  const target=loc?new URL(loc,cfg.processUrl):null;
  const html=await response.text();
  const redirect=[301,302,303,307,308].includes(response.status)&&target?.origin==='https://sandbox.payfast.co.za'&&
    !/error|invalid|login/i.test(target.pathname)&&/eng|checkout|payment/.test(target.pathname);
  const form=response.ok&&/<form/i.test(html)&&/payment method|pay now|select a payment|pay with|sandbox payment/i.test(html);
  const issue=/invalid signature|signature mismatch|signature is invalid/i.test(html)?'signature':
    /merchant (?:id|key).{0,25}(?:invalid|incorrect)|invalid merchant/i.test(html)?'merchant':
    /invalid email|email.{0,20}not valid/i.test(html)?'email':/captcha|cloudflare|access denied/i.test(html)?'gateway':'unclassified';
  t.diagnostic('Hosted sandbox response '+JSON.stringify({status:response.status,sameOriginRedirect:Boolean(redirect),
    paymentForm:form,issue:redirect||form?'none':issue}));
  if(!redirect&&!form)throw Error('No recognisable PayFast sandbox checkout handoff');
});
