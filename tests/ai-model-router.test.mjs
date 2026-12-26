import test from 'node:test';
import assert from 'node:assert/strict';
import { selectAiRoute, withRoutingBudget, GOOGLE_MODELS } from '../services/aiModelRouter.mjs';

test('only explicit bounded trade classification uses Lite', () => {
  for (const text of ['plumber', 'Find me an electrician', 'Need a painter']) {
    assert.equal(selectAiRoute('intent', { text }).model, GOOGLE_MODELS.lite);
  }
  for (const text of ['Ngidinga umuntu ozolungisa ipayipi', 'Ke hloka motho ea lokisang motlakase', 'My sink leaks and the breaker trips', 'not sure what trade']) {
    assert.equal(selectAiRoute('intent', { text }).model, GOOGLE_MODELS.reasoning);
  }
  assert.equal(selectAiRoute('intent', { text: 'plumber', hasImage: true }).model, GOOGLE_MODELS.reasoning);
});

test('bounded project work starts standard; images, scope, uncertainty and retry promote', () => {
  const simple = { text: 'Paint 2 interior walls.' };
  for (const task of ['estimate', 'intake']) {
    assert.equal(selectAiRoute(task, simple).model, GOOGLE_MODELS.standard);
    for (const signals of [{ ...simple, hasImage: true }, { ...simple, historyCount: 2 }, { ...simple, floorPlan: true }, { ...simple, qualityRetry: true }, { text: 'Build a room and rewire it' }]) {
      const route = selectAiRoute(task, signals);
      assert.equal(route.model, GOOGLE_MODELS.reasoning);
      assert.equal(route.thinking, 'MEDIUM');
      assert.ok(route.reserveCents >= 200);
    }
  }
});

test('open-ended, card and record-grounded work never use Lite', () => {
  for (const task of ['conversation', 'business', 'property', 'legacy_ai', 'card']) {
    const route = selectAiRoute(task, { text: 'painter' });
    assert.equal(route.model, GOOGLE_MODELS.reasoning);
  }
  assert.equal(selectAiRoute('conversation', { hasImage: true }).thinking, 'MEDIUM');
  assert.equal(selectAiRoute('conversation', { historyCount: 2 }).thinking, 'MEDIUM');
  assert.equal(selectAiRoute('conversation', { text: 'Hello' }).thinking, 'LOW');
});

test('route budget only raises reservation and preserves account and limit fields', () => {
  const profile = { reserveCents: 50, sessionLimit: 4, imageLimit: 1, kind: 'customer_project', accountId: 'fixture' };
  const decision = selectAiRoute('estimate', { hasImage: true });
  assert.deepEqual(withRoutingBudget(profile, decision), { ...profile, reserveCents: decision.reserveCents });
  assert.deepEqual(withRoutingBudget(profile, selectAiRoute('intent', { text: 'plumber' })), profile);
  assert.equal(profile.reserveCents, 50);
  assert.throws(() => selectAiRoute('untrusted'), /Unsupported AI task/);
});
