// Read-only, exact-target rental summaries. Never route amounts through a language model.
import {ledgerSummary} from './propertyFinance.js';
const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
const norm=value=>String(value??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-ZA');
const periodHint='Please specify the exact tenant name (or property / unit) and month, e.g. “Check the rental account for Example Tenant for December 2026.”';
const iso=d=>d.toISOString().slice(0,10);
function period(text,today){
 const p=norm(text);
 if(!p||p==='this month'||p==='current month')return today.slice(0,7);
 if(p==='last month'||p==='previous month'){
  const d=new Date(today.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-1);return iso(d).slice(0,7);
 }
 const m=p.match(/^([a-z]+)\s+(\d{4})$/);
 if(m){
  const i=months.findIndex(s=>s.toLowerCase()===m[1]||s.slice(0,3).toLowerCase()===m[1]);
  if(i>=0&&Number(m[2])>=1900&&Number(m[2])<=2099)return m[2]+'-'+String(i+1).padStart(2,'0');
 }
 return /^(19\d\d|20\d\d)-(0[1-9]|1[0-2])$/.test(p)?p:null;
}
/** @param {string} q @param {{tenancies:any[],tenants:any[],units:any[],sites:any[],ledger:any[]}} d @param {string} today @param {(cents:number)=>string} cash @param {boolean} rent */
export function rentalAccountAnswer(q,d,today,cash,rent){
 const match=q.match(/\b(?:rent(?:al)? (?:account|summary|statement))\s+(?:for|of)\s+([^.!?;\n]+)/i);
 if(!match)return null;
 if(!rent)return 'Rent records are unavailable for this workspace.';
 const requested=match[1].trim().replace(/\s*,\s*$/,'');
 const parts=requested.match(/^(.+?)\s+(?:for|in|during)\s+(.+)$/i);
 const target=parts?.[1]??requested;
 return rentalAccountSummary(target,parts?.[2]??'',d,today,cash,rent);
}
/** @param {string} target @param {string} requestedMonth @param {{tenancies:any[],tenants:any[],units:any[],sites:any[],ledger:any[]}} d @param {string} today @param {(cents:number)=>string} cash @param {boolean} rent */
export function rentalAccountSummary(target,requestedMonth,d,today,cash,rent,onVerified=()=>{},language="en",pilotTenancyId=null){
 if(!rent)return 'Rent records are unavailable for this workspace.';
 const month=period(requestedMonth,today);
 if(!month)return periodHint;
 if(month>today.slice(0,7))return 'That month is in the future. I can only report recorded entries through '+today+'.';
 const start=month+'-01', next=new Date(start+'T00:00:00Z');
 next.setUTCMonth(next.getUTCMonth()+1);
 const monthEnd=iso(new Date(next.getTime()-86400000));
 const end=monthEnd<today?monthEnd:today;
 const before=iso(new Date(Date.parse(start+'T00:00:00Z')-86400000));
 const aliases=d.tenancies.flatMap(t=>{
  if(pilotTenancyId&&t.id!==pilotTenancyId)return [];
  const tenant=d.tenants.find(n=>n.id===t.tenant_id),unit=d.units.find(u=>u.id===t.unit_id),site=d.sites.find(s=>s.id===unit?.site_id);
  if(!tenant||!unit||!site)return [];
  const variants=[tenant.name,unit.name,site.name+' / '+unit.name,tenant.name+' / '+site.name+' / '+unit.name];
  if(!variants.some(a=>norm(a)===norm(target)))return [];
  const rows=d.ledger.filter(e=>e.tenancy_id===t.id);
  const overlaps=t.starts_on<=end&&(!t.ends_on||t.ends_on>=start);
  const hasEntries=rows.some(e=>e.effective_on>=start&&e.effective_on<=end);
  return (overlaps||hasEntries)?[{tenant,unit,site,rows}]:[];
 });
 if(aliases.length!==1&&language==='af')return aliases.length?'Meer as een huurkontrak pas by dié naam. Gee asseblief die volle naam en eiendom / eenheid.':'Geen presiese huurkontrak pas by dié naam vir die tydperk nie. Gaan die naam en huurdatums na.';
 if(aliases.length!==1&&language==='st')return aliases.length?'Ho na le bahiri ba fetang bonngoe ba nang le lebitso leo. Fana ka lebitso le felletseng le setša kapa yuniti.':'Ha ho tumellano ea rente e lumellanang le lebitso leo nakong ena. Lekola lebitso le matsatsi a rente.';
 if(aliases.length!==1)return aliases.length?'More than one tenancy matches that name in the requested period. '+periodHint:'No exact tenancy matches '+target+' for that period. Check the recorded name and lease dates. '+periodHint;
 const {tenant,unit,site,rows}=aliases[0];
 try{
  const opening=ledgerSummary(rows,before), closing=ledgerSummary(rows,end);
  const byId=new Map(rows.map(e=>[e.id,e]));
  let rentCharged=0;
  for(const e of rows){
   if(e.effective_on<start||e.effective_on>end)continue;
   const original=e.kind==='reversal'?byId.get(e.reverses_id):e;
   if(!original||!Number.isSafeInteger(Number(e.amount_cents)))throw Error('Invalid ledger');
   if(original.kind==='rent')rentCharged+=Number(e.amount_cents);
  }
  const charges=closing.charged-opening.charged, payments=closing.paid-opening.paid, credits=closing.credited-opening.credited;
  const amounts=[rentCharged,charges,payments,credits,opening.balance,closing.balance,closing.arrears];
  if(amounts.some(n=>!Number.isSafeInteger(n)))throw Error('Invalid totals');
  // Localise labels, not names or numeric values. All financial calculations
  // remain in this verified ledger calculator, regardless of language.
  const headings=language==='af'?[
   'Aangetekende tydperk: ','Beginsaldo: ','Huur gehef in tydperk: ','Ander heffings in tydperk: ','Betalings aangeteken in tydperk: ','Krediete in tydperk: ','Uitstaande saldo op ','Kredietsaldo: ','Agterstallig op ',
   'Bedrae is ná terugskrywings. Aangetekende betalings is nie met bankstate gerekonsilieer nie. Geen veranderinge aangebring nie.'
  ]:language==='st'?[
   'Nako e tlalehiloeng: ','Saldo ea pele: ','Rente e lefisitsoeng nakong ena: ','Litefiso tse ling: ','Litefo tse tlalehiloeng: ','Likhrediti nakong ena: ','Chelete e saletseng ka la ','Chelete e setseng e le mokitlane: ','Chelete e siiloeng ke nako ka la ',
   'Lichelete li bontšitsoe ka mor’a litokiso tsa rekoto. Litefo ha lia netefatsoa le banka. Ha ho letho le fetotsoeng.'
  ]:language==='zu'?[
   'Isikhathi esirekhodiwe: ','Ibhalansi yokuqala: ','Irenti ekhokhiswe ngalesi sikhathi: ','Ezinye izindleko: ','Izinkokhelo ezirekhodiwe: ','Amakhredithi: ','Ibhalansi esele ngomhla ka-','Imali eyikhredithi: ','Imali esidlule isikhathi sokuyikhokha ngomhla ka-',
   'Lezi zibalo sezicabangela izinguquko ezenziwe kumarekhodi. Izinkokhelo azikaqhathaniswa nesitatimende sasebhange. Akukho okushintshiwe.'
  ]:null;
  const report=headings?[
   tenant.name+' · '+site.name+' / '+unit.name,
   headings[0]+start+' – '+end,
   headings[1]+cash(opening.balance),headings[2]+cash(rentCharged),
   ...(charges!==rentCharged?[headings[3]+cash(charges-rentCharged)]:[]),
   headings[4]+cash(payments),...(credits!==0?[headings[5]+cash(credits)]:[]),
   headings[6]+end+': '+cash(Math.max(0,closing.balance)),
   ...(closing.balance<0?[headings[7]+cash(-closing.balance)]:[]),
   headings[8]+end+': '+cash(closing.arrears),headings[9]
  ].join('\n'):[tenant.name+' · '+site.name+' / '+unit.name,
   months[Number(month.slice(5))-1]+' '+month.slice(0,4)+' (recorded '+start+' to '+end+')',
   'Opening balance: '+cash(opening.balance),
   'Rent charged in period: '+cash(rentCharged),
   ...(charges!==rentCharged?['Other charges in period: '+cash(charges-rentCharged)]:[]),
   'Payments recorded in period: '+cash(payments),
   ...(credits!==0?['Credits in period: '+cash(credits)]:[]),
   'Outstanding balance as at '+end+': '+cash(Math.max(0,closing.balance)),
   ...(closing.balance<0?['Credit balance: '+cash(-closing.balance)]:[]),
   'Overdue as at '+end+': '+cash(closing.arrears),
   'Amounts are net of ledger reversals. Recorded payments are not bank reconciled. No changes made.'
  ].join('\n');
  onVerified();
  return report;
 }catch{return 'I cannot verify the complete rental ledger for that period. Please review the rental statement. No changes made.';}
}
