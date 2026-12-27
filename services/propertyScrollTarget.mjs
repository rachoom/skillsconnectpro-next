/** Resolve the first useful, permitted working area for a property module. */
export function propertyScrollTarget({tab='overview',filter='',enabled=true,canManage=false,canFinance=false,owner=false,hasMeters=false}={}){
 if(!enabled)return 'pm-inactive';
 if(filter==='records'&&tab==='expenses')return 'pm-records-expenses';
 if(filter&&['sites','units','tenants','leases','rent','maintenance'].includes(tab))return 'pm-records-'+tab;
 switch(tab){
  case 'overview':return 'pm-overview';
  case 'sites':return canManage?'pm-form-site':'pm-records-sites';
  case 'units':return canManage?'pm-form-unit':'pm-records-units';
  case 'tenants':return canManage?'pm-form-tenant':'pm-records-tenants';
  case 'leases':return canManage?'pm-form-tenancy':'pm-records-leases';
  case 'rent':return 'pm-records-rent';
  case 'utilities':return canFinance?(hasMeters?'pm-form-reading':'pm-form-meter'):'pm-records-utilities';
  case 'expenses':return canFinance?'pm-form-expense':'pm-records-expenses';
  case 'maintenance':return canManage?'pm-form-maintenance':'pm-records-maintenance';
  case 'documents':return canManage?'pm-form-document':'pm-records-documents';
  case 'assistant':return 'pm-form-assistant';
  case 'settings':return owner?'pm-form-settings':canManage?'pm-import':'pm-records-settings';
  case 'reports':return 'pm-records-reports';
  default:return 'pm-overview';
 }
}

