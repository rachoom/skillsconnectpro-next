import {isPilotTenantAlias} from './propertyRentExecution.mjs';
function financeSignals(q){
 const costs=/\b(?:expenses?|expenditure|spent|spending|costs?|uitgawes?|ditshenyehelo|izindleko)\b/.test(q);
 const funds=costs||/\b(?:rent|rents|rental|money|charges?|financ\w*|income|receipts?|paid|pay|payments?|balances?|arrears|outstanding|owes?|debt\w*|collections?|irenti|yerenti|huurgeld|huur|betalings?|betaal|ontvang|skuld|verskuldig|agterstallig|saldo|uitstaande|tefo|ditefo|inkokhelo|izinkokhelo|rente|kolota|kolotang|lefile|molato|abakweleta|usakweleta|ukweleta|ukhokhe|unpaid)\b/.test(q);
 return {costs,funds};
}
export const asksFinance=question=>financeSignals(clean(question)).funds;

// Independent checks for the read-only reports. Never use a model-supplied
// property, date or lease window without evidence from the original request.
const clean=s=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ').replace(/[?!.]+$/,'');
const words=s=>' '+clean(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
const mentions=(q,s)=>!!s&&words(s).trim()!==''&&words(q).includes(words(s));
const mentionsProperty=(q,s)=>mentions(q,s)||mentions(q,'e'+s)||mentions(q,'kwa'+s);
const months='january february march april may june july august september october november december'.split(' ');
const afMonths='januarie februarie maart april mei junie julie augustus september oktober november desember'.split(' ');
// Date evidence from supported South African language utterances.
const localMonthNumbers=Object.freeze({disemba:12,tshitwe:12,kadisemba:12});
// Detect the language of a report for formatting verified values, not permission.
export function reportLanguage(question=''){
 const q=clean(question);
 if(/\b(?:hoeveel|skuld|verskuldig|agterstallig|huurgeld|toetshuurder|huurder|asseblief|watter|hierdie|verlede|betaal|betaling|saldo|huur|uitstaande|uitgawes?|onderhoud|huurkontrak(?:te)?|eenhede|woonstelle|leeg|herstelwerk|verval)\b/.test(q))return 'af';
 if(/\b(?:mohiri|kolota|kolotang|bokae|molato|tefo|ditefo|rente|kopo|lefile)\b/.test(q))return 'st';
 return 'en';
}
// The only semantic alias resolved by the server is the approved test tenancy.
// A model cannot select that tenancy unless the original text expressly names it.
const readAlias=/\b(?:(?:my|our|the) (?:designated |authorised |authorized )?(?:test|pilot|demo) tenant|my toets ?huurder|mohiri [ow]a ka [ow]a teko|(?:ku|u)mqashi wami wokuhlola)\b/giu;
function pilotTarget(data,pilotTenancyId){
 if(!pilotTenancyId)return null;
 const t=data.tenancies.find(t=>t.id===pilotTenancyId);
 const n=data.tenants.find(n=>n.id===t?.tenant_id),u=data.units.find(u=>u.id===t?.unit_id),s=data.sites.find(s=>s.id===u?.site_id);
 return n&&u&&s?n.name+' / '+s.name+' / '+u.name:null;
}
export function reportTarget(target,{question,data,pilotTenancyId}){
 if(!isPilotTenantAlias(target))return target;
 return question&&(mentions(question,target)||[...clean(question).matchAll(readAlias)].length===1)?pilotTarget(data,pilotTenancyId):null;
}
export function periods(q,today){
 const current=today.slice(0,7);
 const previous=new Date(current+'-01T00:00:00Z');
 previous.setUTCMonth(previous.getUTCMonth()-1);
 const out=[];
 for(const match of q.matchAll(/\b((?:19|20)\d\d-\d\d|[a-z]+ (?:19|20)\d\d|(?:this|current|last|previous) month|(?:hierdie|verlede|vorige) maand)\b/g)){
  const s=match[1];
  if(/^\d/.test(s)){out.push(s);continue;}
  if(/ (?:month|maand)$/.test(s)){out.push(/^(last|previous|verlede|vorige)/.test(s)?previous.toISOString().slice(0,7):current);continue;}
  const [name,y]=s.split(' ');
  const i=months.findIndex((m,i)=>name===m||name===m.slice(0,3)||name===afMonths[i]);
  const n=i>=0?i+1:localMonthNumbers[name];
  if(n)out.push(y+'-'+String(n).padStart(2,'0'));
 }
 return [...new Set(out)].sort();
}

const local=(tool,args={})=>JSON.stringify({status:'plan',calls:[{tool,args}]});
export function quickReport(question,today){
 const q=clean(question).replace(/^(?:thabo,? )?(?:please )?(?:show (?:me )?)?/,'');
 if(/^(?:vacant units|(?:which|what) units are (?:vacant|unoccupied)|yimaphi amayunithi angenamuntu|ke li-unit life tse se nang bahiri|watter eenhede staan leeg)$/.test(q))return local('occupancy');
 if(/^(?:outstanding (?:rent )?balances|who is behind on rent|obani abakweleta irenti|ke bo-mang ba kolotang rente|wie skuld nog huurgeld)$/.test(q))return local('arrears');
 const repair=q.match(/^(open|overdue) maintenance(?: requests)?$/);
 if(repair)return local('maintenance',{status:repair[1]});
 const leases=q.match(/^(?:which )?leases (?:expire|expiring) (?:within|in) (?:the next )?(\d{1,3}) days$/);
 if(leases)return local('lease_expiry',{days:Number(leases[1]),direction:'upcoming'});
 // A plain current-balance request needs no AI token or reporting period.
 // Any additional date, comparison, or scope is left to the model and verifier.
 const balance=q.match(/^(?:how much does (.+?) (?:still )?owe|hoeveel skuld (.+?)(?: nog)?|watter bedrag is (.+?) nog verskuldig|wat is (.+?) se uitstaande saldo|(.+?) o ntse a kolota bokae|(.+?) (?:o|o ntse a) kolota bokae)$/u);
 const target=balance?.slice(1).find(Boolean);
 if(target&&!/\b(?:and|or|for|in|at|on|by|since|en|of|teen|sedert|maand|month|year|jaar|today|tomorrow|yesterday|gister|môre|vandag|desember|december)\b|[;:]/u.test(target))
  return local('rental_account',{target,month:today.slice(0,7)});
 const rent=q.match(/^(?:(?:check|view) )?(?:the )?rent(?:al)? (?:account|statement|summary) (?:for|of) ([^.!?;]+?)(?: (?:for|during|in) ([a-z]+ \d{4}|\d{4}-\d{2}|(?:this|current|last|previous) month))?(?:\. tell me the total rent charged, payments received and outstanding balance\. do not modify any records)?$/);
 if(rent&&!/\b(and|also|then|or|for|during|in)\b/.test(rent[1])){
  const month=rent[2]?periods(rent[2],today)[0]:today.slice(0,7);
  if(month)return local('rental_account',{target:rent[1],month});
 }
 return null;
}

// Fail closed on detectable omissions and scope changes. These signals are
// conservative cross-checks, not a replacement for language evaluation.
export function matchesQuestion(calls,{question,data,today,pilotTenancyId}){
 const bound=pilotTarget(data,pilotTenancyId);
 const original=clean(question);
 const explicitAlias=[...original.matchAll(readAlias)];
 if(explicitAlias.length&&(!bound||!calls.some(c=>c.tool==='rental_account'&&isPilotTenantAlias(c.args.target))))return false;
 const q=explicitAlias.length?original.replace(readAlias,()=>clean(bound)):original;
 // Independently validate alias-to-record mapping; unrelated names and periods
 // must still match the exact scoped target.
 calls=calls.map(c=>c.tool==='rental_account'?{...c,args:{...c.args,target:reportTarget(c.args.target,{question,data,pilotTenancyId})}}:c);
 if(calls.some(c=>c.tool==='rental_account'&&!c.args.target))return false;
 if(/\b(?:except|excluding|exclude|without|omit|moenie|don'?t|never|ignore|instead of|se ke|ungafaki|behalwe|uitgesluit|sonder|moet nie|nie)\b/.test(q))return false;
 const has=t=>calls.some(c=>c.tool===t);
 const vacancy=/\b(?:vacan\w*|occup\w*|unoccupied|empty|utilisation|leeg|angenamuntu|se nang bahiri)\b/.test(q);
 const repair=/\b(?:maintenance|repairs?|work orders?|onderhoud|herstelwerk|ditokiso|ukulungisa)\b/.test(q);
 const lease=/\b(?:leases?|expir\w*|huurkontrakte?|huurkontrak|huurkontrakte|verval)\b/.test(q);
 const {costs,funds}=financeSignals(q);
 const dates=periods(q,today);
 const sites=data.sites.filter(s=>mentionsProperty(q,s.name));
 // isiZulu can attach a subject marker to a person's name. Only accept a
 // complete registered name. Refuse collisions with another literal name.
 const tenantMention=name=>mentions(q,name)||(/\b(?:ukhokhe|ukhokha|usakweleta|yerenti|irenti)\b/u.test(q)&&mentions(q,'u'+name));
 const tenants=data.tenants.filter(n=>tenantMention(n.name));
 // A known first name alone is not safe evidence for a portfolio-wide answer.
 const partialTenant=data.tenants.some(n=>!tenantMention(n.name)&&n.name.trim().split(/\s+/).length>1&&
   mentions(q,n.name.trim().split(/\s+/)[0])&&!tenants.some(t=>clean(t.name).split(' ')[0]===clean(n.name).split(' ')[0]));
 if(partialTenant)return false;
 const units=data.units.filter(u=>mentions(q,u.name)&&(!/^\d+$/.test(u.name)||q.includes('/ '+u.name)||q.includes('unit '+u.name)));
 const financial=has('rental_account')||has('arrears')||has('portfolio_financials');
 if(calls.filter(c=>['arrears','rental_account','portfolio_financials'].includes(c.tool)).length>1)return false;
 if(vacancy!==has('occupancy')||repair!==has('maintenance')||lease!==has('lease_expiry')||funds!==financial)return false;
 if(costs&&!has('portfolio_financials'))return false;
 if(/\b(?:delete|transfer|send|notify|email|approve|schedule|reverse|refund|cancel|whatsapp|remove|forecast|predict|boek|registreer|skep|voeg|krediteer|krediet|stuur|verwyder|rekota|ngolisa|qopha)\b/.test(q))return false;
 if(/\b(?:yesterday|tomorrow|quarter|annually|last year|this year|last week|next month|gister|môre|kwartaal|verlede jaar|hierdie jaar|verlede week|volgende maand|maobane|hosane|izolo|kusasa|\d{4}-\d\d-\d\d)\b/.test(q))return false;
 if(/\b(?:last|previous|past|next) \d+ months?|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|januarie|februarie|maart|mei|junie|julie|augustus|oktober|desember)\b(?! (?:19|20)\d\d)/.test(q))return false;
 if(!dates.length&&/\b(?:19\d\d|20\d\d|january|february|march|april|may|june|july|august|september|october|november|december)\b/.test(q))return false;
 if(dates.length>2||dates.length===2&& !/\b(?:to|through|until|between|from|tot)\b/.test(q))return false;
 if(dates.length&&!has('rental_account')&&!has('portfolio_financials'))return false;
 if(dates.length&&(vacancy||repair||has('arrears'))&&!/\b(?:current|currently|today|now)\b/.test(q))return false;
 if(sites.length>1)return false;
 if((tenants.length||units.length)&&!has('rental_account'))return false;
 const month=dates[0]??today.slice(0,7);
 const account=calls.find(c=>c.tool==='rental_account');
 // An account name belongs to its own report, not a separate lease window.
 const scope=account?q.replace(clean(account.args.target),' ' ):q;
 for(const {tool,args:a} of calls){
  if(tool==='rental_account'){
   if(![...tenants,...units].length||(!mentions(q,a.target)&&!tenants.some(t=>clean(t.name)===clean(a.target)))||dates.length>1||a.month!==month)return false;
   if([...tenants,...sites,...units].some(row=>!mentions(a.target,row.name)))return false;
   continue;
  }
  if(a.property&&!mentionsProperty(q,a.property))return false;
  if(sites.length&&clean(a.property??'')!==clean(sites[0].name))return false;
  if(!a.property&&/\b(?:for|in|of) (?!all\b|our\b|the\b|this\b|last\b|previous\b|current\b|each\b|\d+\b|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?) \d{4})\p{L}/u.test(scope))return false;
  if(!a.property&&/\bat (?!all\b|the moment\b)|\b(?:for|in) (?:unit|flat|building|property|tenant) \S/.test(scope))return false;
  if(tool==='portfolio_financials'){
   if(!dates.length||a.startMonth!==month||a.endMonth!==dates.at(-1))return false;
   if(/\b(?:by property|per property|each property|by building|per eiendom|volgens eiendom)\b/.test(q)&&a.groupBy!=='property')return false;
   if(/\b(?:monthly|by month|per month|each month|per maand|maandeliks)\b/.test(q)&&a.groupBy!=='month')return false;
  }
  if(tool==='arrears'&&(!/\b(?:arrears|owe\w*|outstanding|balance\w*|behind|unpaid|overdue|debt\w*|irenti|yerenti|huurgeld|skuld|verskuldig|agterstallig|kolota|kolotang|molato|ukweleta|usakweleta)\b/.test(q)||/\b(?:payments?|paid|receipts?)\b/.test(q)))return false;
  if(tool==='lease_expiry'){
   const days=q.match(/\b(\d+) (?:days?|dae)\b/);
   if(!days||a.days!==Number(days[1])||a.direction!==(/\b(?:expired|past|ago|previous|last \d+)\b/.test(q)?'past':'upcoming'))return false;
  }
  if(tool==='maintenance'){
   if(/\b(?:overdue|late|behind schedule|agterstallig)\b/.test(q)&&a.status!=='overdue')return false;
   if(/\bopen\b/.test(q)&&!/\boverdue\b/.test(q)&&a.status!=='open')return false;
   if(/\ball (?:maintenance|repairs)\b/.test(q)&&a.status!=='all')return false;
  }
 }
 return true;
}
