import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {maintenanceContractorSelection} from '../services/maintenanceContractorSelection.mjs';
import {businessActivityDestination} from '../services/businessActivityNavigation.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const id='12345678-1234-4321-8765-123456789abc';
test('a contractor choice is optional, valid and exclusive',()=>{
 assert.deepEqual(maintenanceContractorSelection({}),{contractorId:null,providerId:null});
 assert.deepEqual(maintenanceContractorSelection({contractorSource:'own',ownContractorId:id}),{contractorId:id,providerId:null});
 assert.deepEqual(maintenanceContractorSelection({contractorSource:'scp',scpProviderId:'42'}),{contractorId:null,providerId:42});
 for(const v of [{contractorSource:'own'},{contractorSource:'scp',scpProviderId:'0'},{contractorSource:'scp',scpProviderId:'42',ownContractorId:id},{contractorSource:'none',scpProviderId:'42'}])assert.equal(maintenanceContractorSelection(v),null);
});
test('both manager forms contain the shared optional picker and save through atomic RPCs',()=>{
 for(const path of ['app/business/workspace/workspace.tsx','app/business/property/property-portal.tsx'])assert.match(read(path),/<MaintenanceContractorPicker organisationId=/);
 assert.match(read('app/api/business/records/route.ts'),/business_create_request_with_contractor/);
 assert.match(read('app/api/business/property/route.ts'),/pm_create_maintenance_with_contractor/);
 const api=read('app/api/business/request-contractors/route.ts');
 assert.match(api,/business_memberships/);assert.match(api,/eq\('organisation_id',org\)/);assert.match(api,/eq\('approval_status','approved'\)/);assert.doesNotMatch(api,/contact_phone|contact_email|\.select\('[^']*phone/);
 assert.doesNotMatch(read('components/MaintenanceContractorPicker.tsx'),/provider-bookings|sendMetaWhatsApp/);
});
test('chosen providers route to the direct scheduling flow and private selection pre-fills',()=>{
 const panel=read('app/business/workspace/requests/[id]/booking-panel.tsx');
 assert.match(panel,/useState\(assignedContractorId\|\|''\)/);
 assert.match(panel,/businessProviderBookingHref\(organisationId,preferredProviderId,requestId\)/);
 assert.equal(businessActivityDestination({event_type:'contractor_assigned',detail:'Preferred SCP provider: Example (not contacted)'},{organisationId:'org',requestId:'request'}).href,'/business/workspace/requests/request?org=org#request-bookings');
});
