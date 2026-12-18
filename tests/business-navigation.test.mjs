import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {businessFilter,businessScrollTarget,businessWorkspaceHref} from '../services/businessNavigation.mjs';

test('business function launches land on the next permitted action',()=>{
 const defaults={overview:'business-overview',assistant:'business-assistant-form',sites:'business-form-add_site',requests:'business-form-create_request',schedule:'business-records-schedule',contractors:'business-form-add_contractor',quotes:'business-form-record_quote',reports:'business-records-reports',settings:'business-form-add_member'};
 for(const [tab,target] of Object.entries(defaults))assert.equal(businessScrollTarget({tab,edit:true,owner:true,hasRequests:true}),target);
 for(const tab of ['sites','requests','contractors','quotes','settings'])assert.equal(businessScrollTarget({tab}),`business-records-${tab}`);
 assert.equal(businessScrollTarget({tab:'quotes',edit:true}), 'business-records-quotes');
 assert.equal(businessScrollTarget({tab:'contractors',hasOrg:false}), 'business-form-create_organisation');
});
test('view tiles and counts select records, not a create form',()=>{
 assert.equal(businessScrollTarget({tab:'contractors',edit:true,focus:'records'}),'business-records-contractors');
 assert.equal(businessScrollTarget({tab:'contractors',edit:true,focus:'documents'}),'business-records-documents');
 assert.equal(businessScrollTarget({tab:'contractors',edit:true,filter:'attention'}),'business-records-documents');
 assert.equal(businessScrollTarget({tab:'requests',edit:true,filter:'urgent'}),'business-records-requests');
 assert.equal(businessFilter('requests','urgent'),'urgent');
 assert.equal(businessFilter('requests','pending'),'');
 assert.equal(businessFilter('__proto__','anything'),'');
 assert.equal(businessWorkspaceHref({org:'abc',tab:'requests',site:'xyz',focus:'records',filter:'urgent'}),'/business/workspace?org=abc&tab=requests&site=xyz&focus=records&filter=urgent');
 assert.equal(businessWorkspaceHref({tab:'not-a-tab',focus:'records'}),'/business/workspace');
});
test('all navigation targets have a corresponding section or RecordForm',()=>{
 const workspace=readFileSync(new URL('../app/business/workspace/workspace.tsx',import.meta.url),'utf8');
 for(const id of ['overview','assistant-form','records-sites','records-requests','records-schedule','records-contractors','records-documents','records-quotes','records-reports','records-settings'])assert.ok(workspace.includes(`"business-${id}"`),id);
 for(const action of ['create_organisation','add_site','create_request','add_contractor','track_document','record_quote','add_member'])assert.ok(workspace.includes(`action="${action}"`),action);
 const booking=readFileSync(new URL('../app/business/workspace/requests/[id]/booking-panel.tsx',import.meta.url),'utf8');
 assert.ok(booking.includes('id="request-booking-form"'));
 const request=readFileSync(new URL('../app/business/workspace/requests/[id]/page.tsx',import.meta.url),'utf8');
 assert.ok(request.includes("href:'#request-booking-form'"));
});
