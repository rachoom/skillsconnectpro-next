import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Property app landing uses elegant ivory and occasional champagne two-tone headings',()=>{
 const page=read('app/property-management/page.tsx'),style=read('app/property-management/property-management.module.css');
 assert.match(page,/A brighter way to manage <em>your properties/);
 assert.match(page,/<span className=\{s\.headingAccent\}>your property portfolio/);
 assert.match(page,/<span className=\{s\.headingAccent\}>Our connected platform/);
 assert.match(style,/--property-title-cream:#f9f2e5/);
 assert.match(style,/\.hero h1 em \{color:var\(--property-highlight\)/);
 assert.match(style,/\.headingAccent \{color:var\(--property-highlight\)/);
 assert.match(style,/html\[data-scp-theme='light'\].*\.headingAccent/);
});
test('Property workspace and Business Suite use cream dark headings and readable warm dark light headings',()=>{
 for(const f of ['app/business/property/property.module.css','app/business/workspace/workspace.module.css']){
  const css=read(f);
  assert.match(css,/html:not\(\[data-scp-theme='light'\]\)/);
  assert.match(css,/\.page :is\(h1,h2,h3\)/);
  assert.match(css,/html\[data-scp-theme='light'\]/);
  assert.match(css,/@media print/);
 }
 const welcome=read('components/WorkspaceWelcome.tsx');
 assert.match(welcome,/goldAccent && title==='A brighter day for your portfolio\.'/);
 assert.match(welcome,/styles.headingAccent/);
});
test('quotations interface never implies that contacting a contractor automatically requests a price',()=>{
 const property=read('app/business/property/property-portal.tsx');
 const business=read('app/business/workspace/workspace.tsx');
 assert.match(property,/Contact contractors for a quote/);
 assert.match(property,/Record & approve quotations/);
 assert.match(property,/does not automatically send formal requests for quotation/);
 assert.match(business,/choose Request quotation/);
 assert.match(business,/private contractor, contact them directly/);
 assert.match(business,/Contact a contractor for a price/);
 assert.match(business,/switchTab\("contractors","records"\)/);
});
