import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
test('guided intake minimizes thinking while retaining existing output cost ceiling', () => {
 const source=read('../app/api/project-intake/assess-v2/route.ts');
 assert.match(source,/maxOutputTokens: 1100, thinkingConfig: \{ thinkingLevel: ThinkingLevel.MINIMAL \}/);
 assert.match(source,/compact-minimal-v1/);
 assert.match(source,/thoughtTokens: response.usageMetadata\?\.thoughtsTokenCount/);
});
test('cost accounting includes thinking tokens',()=>assert.match(read('../services/aiUsageGuard.ts'),/Number\(usage.candidatesTokenCount \|\| 0\)\) \+ Math.max\(0, Number\(usage.thoughtsTokenCount/));
