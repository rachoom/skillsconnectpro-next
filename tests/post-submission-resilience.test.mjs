import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
test('unmatched customer lifecycle reads are normal while writes require selection', () => {
 const source = read('../services/marketplace/lifecycle.ts');
 assert.match(source, /const match = await loadOptionalMatch\(projectId\);\s*if \(!match\) return null/);
 assert.match(source, /if \(!match\) throw new Error\('A selected provider is required/);
});
test('customer feed respects routing kill switch',()=>assert.match(read('../app/api/projects/[id]/responses/route.ts'), /if \(process.env.MARKETPLACE_AUTOROUTING_ENABLED !== 'false'\)/));
test('auth return cookie uses host-aware policy on both write and clear',()=>{
 for(const path of ['../app/api/auth/remember-return-path/route.ts','../app/auth/callback/route.ts']) assert.match(read(path), /domain: authReturnCookieDomain\(new URL\(request.url\).hostname\)/);
 assert.match(read('../services/authRedirect.ts'), /hostname === 'skillsconnectpro.co.za' \|\| hostname === 'www.skillsconnectpro.co.za'/);
});
