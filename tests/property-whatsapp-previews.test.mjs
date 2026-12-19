import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('main marketing link uses an existing small brand image, not the 2 MB hero asset',()=>{
 const root=read('app/layout.tsx'),home=read('app/page.tsx');
 assert.match(root,/url: '\/og-image\.jpg'/);
 assert.match(root,/images: \['\/og-image\.jpg'\]/);
 assert.match(home,/HERO_SOCIAL_IMAGE = '\/og-image\.jpg'/);
 assert.doesNotMatch(root,/url: '\/artisans\/hero-welder\.jpg'/);
});
test('Property Management has its own featured social image for its public marketing page',()=>{
 const page=read('app/property-management/page.tsx');
 assert.match(page,/images:\[\{url:'\/property-management\/open\/opengraph-image'/);
 assert.match(page,/card:'summary_large_image'/);
});
test('client share link loads social metadata publicly but does not expose private portfolio records',()=>{
 const page=read('app/property-management/open/page.tsx');
 const auto=read('app/property-management/open/auto-enter-workspace.tsx');
 assert.match(page,/generateMetadata\(/);
 assert.ok(page.includes("shareUrl:domain+'/property-management/open'"));
 assert.ok(page.includes("encodeURIComponent(org)"));
 assert.match(page,/robots:\{index:false,follow:false\}/);
 assert.match(page,/\[0-9a-f\]\{8\}/);
 assert.match(page,/\/business\/property\?org=/);
 assert.match(page,/Only authorised company members/);
 assert.match(page,/A brighter way to manage/);
 assert.match(auto,/window\.location\.replace\(destination\)/);
 for(const secret of ['pm_tenants','pm_units','tenantSnapshot','service_role','auth.users'])assert.ok(!page.includes(secret),'Public share page does not query '+secret);
});
test('branded image generation uses original SCP property photograph and correct social dimensions',()=>{
 const og=read('app/property-management/open/opengraph-image.tsx');
 assert.match(og,/width:1200,height:630/);
 assert.match(og,/contentType='image\/png'/);
 assert.match(og,/property-portfolio\.webp/);
 assert.match(og,/Property/);
 assert.match(og,/Management\./);
 assert.match(og,/PRIVATE · PERSONALISED · SECURE/);
});
