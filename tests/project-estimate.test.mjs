import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { NextResponse } from 'next/server.js';
import ts from 'typescript';

function loadSource(path, overrides = {}) {
  const source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require: (name) => overrides[name],
    console: { warn() {}, error() {} },
    process: { env: { GEMINI_API_KEY: 'fixture-only' } },
  });
  return exports;
}

const parser = loadSource('../services/projectEstimate.ts');
const estimate = {
  materials: [{ name: 'Primer', quantity: '2 tins', unitCost: 160, total: 320 }],
  materialsTotal: 300,
  toolsNeeded: 50,
  laborHours: 0,
  laborNotes: 'Labour is supplied by the customer.',
  recommendedService: 'Painter',
  estimateType: 'refined',
  clarifyingQuestions: [],
};

function routeWith({ text, cached } = {}) {
  const calls = { ai: 0, settled: 0, writes: 0 };
  const route = loadSource('../app/api/estimate/route.ts', {
    'next/server': { NextResponse },
    '@google/genai': {
      ThinkingLevel: { MINIMAL: 'MINIMAL' },
      GoogleGenAI: class { models = { generateContent: async (params) => {
        calls.ai++;
        calls.config = params.config;
        return { text, candidates: [{ finishReason: 'MAX_TOKENS' }] };
      } }; },
    },
    '@/services/projectEstimate': parser,
    '@/services/publicRequestGuard': {
      enforcePublicRequestLimit: async () => null,
      readBoundedJson: (request) => request.json(),
      publicRequestError: () => null,
    },
    '@/services/aiUsageGuard': {
      customerProjectUsage: (hasImage) => ({ hasImage }),
      readAiResponseCache: async () => cached,
      writeAiResponseCache: async () => { calls.writes++; },
      reserveAiUsage: async () => ({ allowed: true, reservation: { id: 'fixture' } }),
      markAiAttempt: () => {},
      settleAiUsage: async () => { calls.settled++; },
      releaseAiUsage: async () => {},
      withAiUsageCookie: (response) => response,
    },
  });
  const request = new Request('https://example.test/api/estimate', {
    method: 'POST',
    body: JSON.stringify({ prompt: 'Paint two interior walls.' }),
  });
  return { run: () => route.POST(request), calls };
}

test('truncated model output is reported and never cached as an estimate', async () => {
  const { run, calls } = routeWith({ text: '{"materials":[{"name":' });
  const response = await run();
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, 'ESTIMATE_INCOMPLETE');
  assert.equal(calls.settled, 1);
  assert.equal(calls.writes, 0);
});

test('malformed cached results are regenerated using a structured response', async () => {
  const { run, calls } = routeWith({ cached: { estimate: 'Unfinished model notes' }, text: JSON.stringify(estimate) });
  const response = await run();
  assert.equal(response.status, 200);
  const parsed = JSON.parse((await response.json()).estimate);
  assert.equal(parsed.materialsTotal, 320);
  assert.equal(parsed.laborHours, 0);
  assert.equal(calls.config.thinkingConfig.thinkingLevel, 'MINIMAL');
  assert.ok(calls.config.responseJsonSchema.required.includes('materials'));
  assert.equal(calls.writes, 1);
});

test('partial objects and figures encoded as text cannot become displayed prices', () => {
  for (const text of ['{}', '', JSON.stringify({ ...estimate, laborHours: '4 hours' })]) {
    assert.equal(parser.parseProjectEstimate(text), null);
  }
});
