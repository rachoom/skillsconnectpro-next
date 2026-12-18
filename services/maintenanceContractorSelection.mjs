import {normaliseBusinessProviderId} from './businessProviderBooking.mjs';
// Existing clients may omit this optional field. The selected source and ID must agree.
export function maintenanceContractorSelection(input){
 const source=input.contractorSource??'none',own=input.ownContractorId||'',provider=input.scpProviderId||'';
 if(source==='none'&&!own&&!provider)return {contractorId:null,providerId:null};
 if(source==='own'&&typeof own==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(own)&&!provider)return {contractorId:own,providerId:null};
 const providerId=normaliseBusinessProviderId(provider);
 if(source==='scp'&&!own&&providerId)return {contractorId:null,providerId};
 return null;
}
