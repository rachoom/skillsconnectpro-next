/** Return a safe parent when an app page is opened from a bookmark or external link. */
export function appNavigationFallback(pathname,search=''){
 const q=new URLSearchParams(search),org=q.get('org');
 const orgQuery=org&&/^[0-9a-f-]{36}$/i.test(org)?'org='+encodeURIComponent(org):'';
 const workspace=(path,parts=[])=>path+([orgQuery,...parts].filter(Boolean).length?'?'+[orgQuery,...parts].filter(Boolean).join('&'):'');
 const detail=pathname.match(/^\/business\/workspace\/(contractors|requests|sites)\/[^/]+\/?$/);
 if(detail)return workspace('/business/workspace',['tab='+detail[1],'focus=records']);
 if(pathname.startsWith('/business/workspace/providers/'))return workspace('/business/workspace/providers',q.get('request')?['request='+encodeURIComponent(q.get('request'))]:[]);
 if(pathname==='/business/workspace/providers')return workspace('/business/workspace',['tab=contractors','focus=records']);
 if(pathname==='/business/workspace')return q.get('tab')&&q.get('tab')!=='overview'?workspace('/business/workspace',['tab=overview']):'/business';
 if(pathname==='/business/property')return q.get('tab')&&q.get('tab')!=='overview'?workspace('/business/property',['tab=overview']):'/property-management';
 if(/^\/business\/property\/(receipt|statement)\//.test(pathname))return workspace('/business/property',['tab=rent']);
 if(pathname.startsWith('/business/property/'))return workspace('/business/property');
 if(pathname.startsWith('/business/tenant')&&q.get('view')==='preview')return workspace('/business/property');
 if(pathname.startsWith('/business/admin/'))return '/business/admin';
 if(pathname.startsWith('/artisan-business/tools/quote/'))return '/artisan-business/tools#quotes';
 if(pathname.startsWith('/artisan-business/tools/invoice/'))return '/artisan-business/tools#invoices';
 if(pathname.startsWith('/artisan-business/tools/job/'))return '/artisan-business/tools#jobs';
 if(pathname.startsWith('/artisan-business/tools/'))return '/artisan-business/tools';
 if(pathname.startsWith('/artisan-business/'))return '/artisan-business';
 if(pathname.startsWith('/admin-dashboard/'))return '/admin-dashboard';
 if(pathname.startsWith('/business/'))return '/business';
 if(pathname.startsWith('/project/')||pathname.startsWith('/my-projects/'))return '/my-projects';
 if(pathname.startsWith('/browse-providers/'))return '/browse-providers';
 return '/';
}
/** Do not send a user out of SCP or back into an authentication callback. */
export function isSafeAppHistoryEntry(url,origin){
 if(typeof url!=='string')return false;
 try{const u=new URL(url,origin);return u.origin===origin&&u.protocol.startsWith('http')&&!/^\/(?:auth(?:\/|$)|sign-in(?:\/|$)|api(?:\/|$))/.test(u.pathname);}
 catch{return false;}
}
/** Native history integrates with the App Router and allows returning to earlier workspace tabs. */
export function pushWorkspaceLocation(href){
 if(typeof window==='undefined')return;
 const next=new URL(href,window.location.origin);
 if(next.origin!==window.location.origin)return;
 if(next.href!==window.location.href)window.history.pushState({scpWorkspaceBack:true},'',next.pathname+next.search+next.hash);
}
