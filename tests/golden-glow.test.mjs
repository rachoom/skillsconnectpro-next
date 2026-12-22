import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const palette=read('app/golden-glow.css');
test('the approved Golden Glow palette loads across the application',()=>{
  assert.match(read('app/layout.tsx'),/import '\.\/golden-glow\.css'/);
  assert.match(palette,/--scp-glow-fill:\s*linear-gradient\(145deg,#fff0c5 0%,#f9d98e 29%,#edbb58 66%,#d99a3f 100%\)/);
  assert.match(palette,/html\[data-scp-theme='light'\][\s\S]*--scp-glow-text: #79501c/);
  assert.match(read('app/globals.css'),/--scp-action-yellow: var\(--scp-glow-gold\)/);
  assert.match(read('app/workspace-design.css'),/--workspace-line: var\(--scp-glow-line\)/);
  assert.doesNotMatch(read('app/artisan-business/provider-gold.css'),/--scp-glow-fill:/);
});
test('shared golden edge reaches the main workspace surfaces and the mobile menu',()=>{
  for(const file of ['app/business/property/property.module.css','app/business/workspace/workspace.module.css','app/my-projects/workspace.module.css','components/ModuleTiles.module.css','components/AppNavigation.module.css','components/ControlledProviderDirectory.module.css','components/HomeImprovementAssistant.module.css']){
    assert.match(read(file),/var\(--scp-glow-edge\)/,file);
  }
});
test('the decorative action treatment is screen scoped; provider documents remain printable',()=>{
  assert.match(palette,/@media screen/);
  assert.match(palette,/@media print/);
  assert.doesNotMatch(palette,/data-transaction-status|bg-red-|bg-green-/);
  assert.match(read('app/artisan-business/tools/suite.css'),/\[data-provider-document\] article \{box-shadow:none!important/);
});

test('dark hero islands in light mode retain readable foregrounds',()=>{
  for(const file of ['app/my-projects/workspace.module.css','app/business/property/property.module.css','app/business/workspace/workspace.module.css']){
    assert.match(read(file),/color:\s*var\(--scp-glow-highlight\) !important/,file);
  }
  assert.match(read('components/AppNavigation.module.css'),/color:#5e411b !important/);
});
