import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aiAllowanceNotice, planRecoveryLinks } from '../services/planRecovery.mjs';

const app = 'https://www.skillsconnectpro.co.za';
const chat = { kind: 'assistant_chat', windowSeconds: 86400 };
const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');

test('property allowance guides customers to the correct property plans and an enquiry, not to contractors', () => {
  const result = aiAllowanceNotice('session_limit', chat, app+'/api/business/property/assistant');
  assert.equal(result.code, 'AI_USAGE_LIMIT');
  assert.match(result.error, /Thabo Property Management/);
  assert.match(result.error, /No rental entries were confirmed/);
  assert.match(result.error, /rolling 24-hour/);
  assert.match(result.error, /buying a current plan does not reset/);
  assert.doesNotMatch(result.error, /send.*project.*provider|lead credits/);
  assert.deepEqual(planRecoveryLinks(result).map(x => x.href), ['/plans?audience=property#property','/business#enquire']);
});

test('per-user AI and photo limits have accurate workspace recovery routes and periods', () => {
  for (const [url, profile, audience, expected] of [
    ['/api/business/assistant', chat, 'business', '/business#enquire'],
    ['/api/assistant/conversation?audience=providers', chat, 'providers', '/plans?audience=providers#providers'],
    ['/api/onboarding/extract-card', {kind:'provider_onboarding',windowSeconds:86400}, 'providers', '/plans?audience=providers#providers'],
    ['/api/estimate', {kind:'customer_project',windowSeconds:604800}, 'homeowners', '/plans?audience=homeowners#homeowners'],
  ]) {
    for (const reason of ['photo_limit','session_limit']) {
      const result = aiAllowanceNotice(reason, profile, app+url);
      assert.equal(result.recovery, audience);
      assert.equal(planRecoveryLinks(result)[0].href, expected);
      assert.match(result.error, profile.windowSeconds===604800 ? /rolling 7-day/ : /rolling 24-hour/);
      assert.match(result.error, /AI credit top-ups are not available online yet/);
      assert.doesNotMatch(result.error, /buy.*lead pack/);
    }
  }
});

test('platform spending cap, unknown failures and permission errors cannot present an upgrade CTA', () => {
  for (const route of ['/api/business/property/assistant','/api/assistant/voice?audience=providers','/api/estimate']) {
    const result = aiAllowanceNotice('monthly_budget', chat, app+route);
    assert.equal(result.code,'AI_PLATFORM_BUDGET');
    assert.match(result.error,/shared monthly budget/);
    assert.match(result.error,/purchase cannot lift/);
    assert.deepEqual(planRecoveryLinks(result),[]);
  }
  assert.deepEqual(planRecoveryLinks(aiAllowanceNotice('unexpected',chat,app+'/api/estimate')),[]);
  assert.deepEqual(planRecoveryLinks({code:'FORBIDDEN',recovery:'property'}),[]);
  assert.deepEqual(planRecoveryLinks({code:'AI_USAGE_LIMIT',recovery:'https://other.example'}),[]);
});

test('property and business have a shared action-oriented label and real recovery links', () => {
  for(const path of ['app/business/property/property-portal.tsx','app/business/workspace/workspace.tsx']) {
    const source = read(path);
    assert.match(source,/Send to Thabo/);
    assert.match(source,/Your request/);
    assert.match(source,/PlanRecoveryLinks payload=\{assistantRecovery\}/);
    assert.doesNotMatch(source, /Ask Thabo/);
  }
  assert.match(read('app/api/assistant/conversation/route.ts'), /notice: reason.error, recovery: reason/);
  assert.match(read('components/LiveMarketplaceAssistant.tsx'), /PlanRecoveryLinks payload=\{voiceRecovery\}/);
  assert.match(read('components/ProjectIntakeV2.tsx'), /PlanRecoveryLinks payload=\{fallbackRecovery\}/);
});
