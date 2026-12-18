/** The next working area is determined by the selected function and actual permissions. */
export const businessTabs=['overview','assistant','sites','requests','schedule','contractors','quotes','reports','settings'];
/** @type {Record<string,string[]>} */
const filters={requests:['active','urgent','in-progress','overdue','completed'],schedule:['confirmed','pending'],quotes:['pending'],contractors:['attention'],reports:['paid','outstanding']};
/** @param {unknown} tab @param {unknown} filter */
export function businessFilter(tab,filter){return typeof tab==='string'&&typeof filter==='string'&&Object.prototype.hasOwnProperty.call(filters,tab)&&filters[tab].includes(filter)?filter:'';}
/** @param {{org?:string,tab?:string,site?:string,focus?:string,filter?:string}} [options] */
export function businessWorkspaceHref({org,tab,site,focus,filter}={}){
 const p=new URLSearchParams();if(typeof org==='string'&&org)p.set('org',org);
 if(tab&&businessTabs.includes(tab)){p.set('tab',tab);if(tab==='requests'&&typeof site==='string'&&site)p.set('site',site);if(focus==='records'||(tab==='contractors'&&focus==='documents'))p.set('focus',focus);const f=businessFilter(tab,filter);if(f)p.set('filter',f);}
 return '/business/workspace'+(p.size?'?'+p.toString():'');
}
export function businessScrollTarget({tab='overview',hasOrg=true,edit=false,owner=false,hasRequests=false,focus='',filter=''}={}){
 if(!hasOrg)return 'business-form-create_organisation';
 if(tab==='contractors'&&(focus==='documents'||filter==='attention'))return 'business-records-documents';
 if(focus==='records'||filter){if(['sites','requests','schedule','contractors','quotes','reports','settings'].includes(tab))return 'business-records-'+tab;}
 switch(tab){
 case 'overview':return 'business-overview';
 case 'assistant':return 'business-assistant-form';
 case 'sites':return edit?'business-form-add_site':'business-records-sites';
 case 'requests':return edit?'business-form-create_request':'business-records-requests';
 case 'schedule':return 'business-records-schedule';
 case 'contractors':return edit?'business-form-add_contractor':'business-records-contractors';
 case 'quotes':return edit&&hasRequests?'business-form-record_quote':'business-records-quotes';
 case 'reports':return 'business-records-reports';
 case 'settings':return owner?'business-form-add_member':'business-records-settings';
 default:return 'business-overview';
 }
}
