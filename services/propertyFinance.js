export function toCents(v){const s=String(v??'').trim();if(!/^\d+(\.\d{1,2})?$/.test(s))throw Error('Enter an amount with at most two decimals.');const [a,b='']=s.split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n>99999999999)throw Error('Amount is too large.');return n;}
export function ledgerSummary(entries,asOf='9999-12-31'){
 const map=new Map(entries.map(e=>[e.id,e]));const v={charged:0,paid:0,credited:0,balance:0,arrears:0,deposit:0};
 for(const e of entries){if(e.effective_on>asOf)continue;const original=e.kind==='reversal'?map.get(e.reverses_id):e;const n=Number(e.amount_cents);if(!original||!Number.isSafeInteger(n))throw Error('Incomplete or invalid ledger.');const kind=original.kind;if(['deposit','deposit_refund','deposit_allocation'].includes(kind)){v.deposit+=n;continue;}v.balance+=n;if(kind==='payment')v.paid-=n;else if(kind==='credit')v.credited-=n;else v.charged+=n;if(['payment','credit'].includes(kind)||(original.due_on||original.effective_on)<asOf)v.arrears+=n;}
 v.arrears=Math.max(0,v.arrears);return v;
}
// A credit balance for one tenancy is not a payment for another tenancy.
export function portfolioOutstanding(entries,asOf='9999-12-31'){
 const byTenancy=new Map();
 for(const e of entries){if(!byTenancy.has(e.tenancy_id))byTenancy.set(e.tenancy_id,[]);byTenancy.get(e.tenancy_id).push(e);}
 const total={balance:0,arrears:0};
 for(const rows of byTenancy.values()){const s=ledgerSummary(rows,asOf);total.balance+=Math.max(0,s.balance);total.arrears+=s.arrears;}
 return total;
}
export function csvCell(v){const t=String(v??'');return '"'+(/^[=+\-@\t\r]/.test(t)?"'"+t:t).replaceAll('"','""')+'"';}
export function parsePropertyCsv(text){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(cell.trim());cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}if(quoted)throw Error('Unfinished quoted CSV field.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);const headers=rows.shift()?.map(h=>h.replace(/^\ufeff/,'').toLowerCase());if(!headers?.includes('property')||!headers.includes('unit')||!headers.includes('rent')||new Set(headers).size!==headers.length)throw Error('CSV needs unique property, unit and rent headers.');if(!rows.length||rows.length>100)throw Error('Import 1 to 100 rows.');return rows.map(r=>{if(r.length!==headers.length)throw Error('CSV columns do not match headers.');return Object.fromEntries(headers.map((h,i)=>[h,r[i]]));});}
