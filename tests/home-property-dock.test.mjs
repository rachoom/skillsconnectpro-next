import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const read=(path)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('mobile bottom dock prioritises Property Management and displays five actions',()=>{
 const source=read('components/PremiumLanding.tsx');
 const start=source.indexOf('<nav className={styles.mobileDock}');
 const bottom=source.slice(start,source.indexOf('</nav>',start));
 assert.ok(start>=0&&bottom.length>0,'mobile dock exists');
 const links=[...bottom.matchAll(/<Link href="([^"]+)"/g)].map(match=>match[1]);
 assert.deepEqual(links,['/get-help','/my-projects','/business/property','/business','/artisan-business','/sign-in']);
 assert.match(bottom,/homeContext\?\.providerAccess\s*\?\s*\(/,'the fifth shortcut is conditional');
 assert.match(bottom,/aria-label="Property Management"/);
 assert.match(bottom,/propertyDockItem/);
 assert.equal(bottom.includes('href="/browse-providers"'),false,'provider discovery moved off the five-item dock');
});
test('provider discovery and Business Suite remain available through main navigation',()=>{
 const source=read('components/PremiumLanding.tsx');
 assert.match(source,/label:'Find a provider'/);
 assert.match(source,/href:'\/browse-providers'/);
 assert.match(source,/label:'Business Suite'/);
 assert.match(source,/href:'\/business'/);
});
test('property dock shortcut is highlighted in dark and light themes',()=>{
 const styles=read('components/PremiumLanding.module.css');
 assert.match(styles,/\.propertyDockItem\s*\{/);
 assert.match(styles,/\.propertyDockItem svg\s*\{/);
 assert.match(styles,/:global\(html\[data-scp-theme='light'\]\) \.propertyDockItem/);
 assert.match(styles,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
});
