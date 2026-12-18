import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('top navigation keeps Join as Provider prominent and points to the provider joining flow',()=>{
 const code=read('components/PremiumLanding.tsx');
 const nav=code.slice(code.indexOf('<div className={styles.navActions}>'),code.indexOf('ref={menuButton}'));
 assert.ok(nav.length>0);
 assert.match(nav,/href=\{homeContext\?\.providerAccess \? "\/artisan-business" : "\/join"\}/);
 assert.match(nav,/Join as provider/);
 assert.match(nav,/Provider workspace/);
 assert.match(nav,/aria-label=\{homeContext\?\.providerAccess/);
 assert.match(nav,/src="\/images\/business\/icons\/contractors\.webp"/);
});
test('premium join button is light, icon-led, mobile-safe and accessible',()=>{
 const code=read('components/PremiumLanding.module.css');
 assert.match(code,/\.navActions \.join \{/);
 assert.match(code,/background: linear-gradient\(127deg,#fff9e9/);
 assert.match(code,/\.navActions \.joinIcon \{/);
 assert.match(code,/\.joinIcon img \{/);
 assert.match(code,/@media \(max-width: 430px\)/);
 assert.match(code,/\.joinCompact \{ display:inline/);
 assert.match(code,/\.navActions \.join:focus-visible/);
 assert.match(code,/@media \(prefers-reduced-motion: reduce\)/);
});
test('provider CTA leaves home navigation and other provider access routes intact',()=>{
 const code=read('components/PremiumLanding.tsx');
 assert.match(code,/href="\/join" className=\{styles.primary\}/);
 assert.match(code,/label:'Artisan Business'/);
 assert.match(code,/href="\/plans\?audience=providers"/);
 assert.match(code,/href="\/property-management"/);
});
