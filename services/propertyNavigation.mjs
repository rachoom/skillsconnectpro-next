/** Public property product links and trusted destinations. No access is granted by a route. */
export const propertyTabs=['overview','sites','units','tenants','leases','rent','utilities','expenses','maintenance','documents','reports','assistant','settings'];

/** @param {unknown} value */
export function normalisePropertyTab(value){return typeof value==='string'&&propertyTabs.includes(value)?value:'';}

/** @param {{org?:string,tab?:string,filter?:string,newWorkspace?:boolean}} [options] */
export function propertyWorkspaceHref({org,tab,filter,newWorkspace}={}){
 const params=new URLSearchParams();
 if(org)params.set('org',org);
 if(newWorkspace)params.set('new','1');
 const destination=normalisePropertyTab(tab);
 if(destination)params.set('tab',destination);
 if(destination&&filter)params.set('filter',filter);
 return '/business/property'+(params.size?'?'+params.toString():'');
}

export const propertyModules=[
 {id:'sites',visualIcon:'properties',label:'Portfolio & units',description:'Keep buildings, units and occupancy records connected.'},
 {id:'tenants',visualIcon:'tenants',label:'Tenants & leases',description:'Manage tenancy details, lease dates and related records.'},
 {id:'rent',visualIcon:'rent',label:'Rent & operating costs',description:'Record rent, expenses and utilities in one workspace.'},
 {id:'maintenance',visualIcon:'maintenance',label:'Maintenance & contractors',description:'Track requests and work alongside your trusted contractors.'},
 {id:'reports',visualIcon:'reports',label:'Reports & oversight',description:'Review portfolio activity and export recorded financial data.'},
 {id:'assistant',visualIcon:'assistant',label:'AI Property Manager',description:'Ask questions about records you are authorised to see.'},
].map(module=>({...module,href:propertyWorkspaceHref({tab:module.id})}));
