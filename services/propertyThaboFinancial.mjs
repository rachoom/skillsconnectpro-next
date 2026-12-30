// New financial actions: whole-source parser, no arbitrary model arguments,
// no bank instruction. A separate default-deny, actor-bound DB grant decides
// whether an exact tenancy is eligible. The database owns the preview math.
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ').replace(/[’]/g,"'");
const token='(?:R|ZAR)\\s*((?:[1-9]\\d{0,2}(?:,\\d{3})+|(?:0|[1-9]\\d{0,8}))(?:\\.\\d{1,2})?)';
const target="([\\p{L}\\p{N}][\\p{L}\\p{N} ._'/\\-]{0,139}?)";
const rx=s=>new RegExp('^'+s+'$','iu');
const cents=s=>{const [a,b='']=s.replaceAll(',','').split('.');const v=Number(a)*100+Number(b.padEnd(2,'0'));return Number.isSafeInteger(v)&&v>0&&v<=10000000?v:null;};
const aliases=/^(?:my|our|the) (?:test|pilot|demo) tenant$|^thabo test tenant$/iu;
const invalidTarget=/\b(?:and|or|then|also|except|all|everyone|please|tomorrow|yesterday|last|next|send|delete|refund|reverse|transfer|pay|credit|discount)\b/iu;
const financialActions=['deposit_receipt','deposit_refund','deposit_allocation','rent_credit','payment_reversal'];
export const financialActionKinds=Object.freeze(financialActions);
/** @returns {{status:'clarify',answer:string}} */
const clarify=answer=>({status:'clarify',answer:answer+' No changes made.'});
function resolve(data,name,today,pilot){
 if(aliases.test(name)){
  const t=data.tenancies.find(t=>t.id===pilot&&t.starts_on<=today&&(!t.ends_on||t.ends_on>=today));
  return t?[t]:[];
 }
 if(invalidTarget.test(name))return [];
 const people=data.tenants.filter(n=>norm(n.name)===norm(name)||norm(n.name).split(' ')[0]===norm(name));
 if(people.length>1)return [];
 const leases=data.tenancies.filter(t=>t.starts_on<=today&&(!t.ends_on||t.ends_on>=today));
 return leases.filter(t=>{
  const u=data.units.find(u=>u.id===t.unit_id&&!u.archived_at),s=data.sites.find(s=>s.id===u?.site_id&&!s.archived_at);
  return !!s&&(people.length===1?t.tenant_id===people[0].id:norm(s.name+' / '+u.name)===norm(name)||norm(u.name)===norm(name));
 });
}
/** @returns {{status:'other'}|{status:'clarify',answer:string}|{status:'prepare',action:string,tenancyId:string,amountCents:number|null,reason:string|null}} */
export function financialInstruction(question,data,today,pilot){
 const q=norm(question).replace(/^(?:thabo[, ]+)?(?:please )?/,'').replace(/[.!?]$/,'');
 let m,action,name,amount=null,reason=null;
 if((m=q.match(rx('(?:capture|record|log) (?:a )?(?:deposit(?: receipt)?|security deposit(?: receipt)?) (?:of )?'+token+' (?:received )?for '+target)))){action='deposit_receipt';amount=cents(m[1]);name=m[2];}
 else if((m=q.match(rx('(?:record|capture|log) (?:a )?deposit refund (?:of )?'+token+' (?:already paid )?for '+target)))){action='deposit_refund';amount=cents(m[1]);name=m[2];}
 else if((m=q.match(rx('(?:transfer|allocate|apply) '+token+" from "+target+"'s deposit (?:to|against) (?:outstanding )?rent")))){action='deposit_allocation';amount=cents(m[1]);name=m[2];}
 else if((m=q.match(rx('(?:give|grant) '+target+' (?:a )?(?:rental|rent) discount of '+token)))){action='rent_credit';name=m[1];amount=cents(m[2]);}
 else if((m=q.match(rx('(?:record|apply) (?:a )?(?:rent|rental|non-cash rental) credit of '+token+' for '+target)))){action='rent_credit';amount=cents(m[1]);name=m[2];}
 else if((m=q.match(rx('reverse '+target+"'s most recent rent payment(?: because (.{5,140}))?")))){action='payment_reversal';name=m[1];reason=m[2]??null;}
 else if(/^refund\b.*\bdeposit\b/i.test(q))return clarify('I can record a refund already paid, but cannot transfer money. If the refund has been paid, say “Record a deposit refund of R300 for [tenant]”.');
 else if(/^(?:apply|allocate|transfer)\b.*\bdeposit\b/i.test(q))return clarify('Specify the exact rand amount and tenancy, and confirm the offset is against the rental account rather than a particular invoice or deposit category.');
 else return {status:'other'};
 if(!['owner','manager','finance'].includes(data.role)||!data.workspace.modules.includes('rent'))return clarify('Finance permission and the rent module are required.');
 if(action==='payment_reversal'&&(!reason||/[;\n]/.test(reason)||/\b(?:and then|also|send|refund|transfer|delete|another|ignore)\b/i.test(reason)))return clarify('Give a correction reason for reversing the most recent recorded rent payment. For example: “Reverse Nandi’s most recent rent payment because duplicate receipt”.');
 if(action!=='payment_reversal'&&!amount)return clarify('Enter one positive rand amount up to R100,000 with at most two decimal places.');
 const rows=resolve(data,name,today,pilot);
 if(rows.length!==1)return clarify('Specify one exact active tenancy; the name or unit is unavailable or ambiguous.');
 const t=rows[0];
 if(t.id!==pilot&&data.role!=='owner')return clarify('This pilot does not permit financial changes to this real tenancy.');
 return {status:'prepare',action,tenancyId:t.id,amountCents:amount,reason};
}
