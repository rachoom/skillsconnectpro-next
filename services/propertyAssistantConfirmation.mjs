import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
const secret=()=>process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY||'';
export function issueRentConfirmation(fields, now=Date.now()) {
  if(!secret())throw new Error('Confirmation service unavailable');
  const payload={...fields,key:randomUUID(),expires:now+10*60*1000};
  const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');
  return encoded+'.'+createHmac('sha256',secret()).update('pm-rent-action:'+encoded).digest('base64url');
}
export function verifyRentConfirmation(token, org, actor, now=Date.now()) {
  if(!secret()||typeof token!=='string'||token.length>2000||!actor)return null;
  const [encoded,sig,...rest]=token.split('.');
  if(!encoded||!sig||rest.length)return null;
  const actual=Buffer.from(sig,'base64url');
  const expected=createHmac('sha256',secret()).update('pm-rent-action:'+encoded).digest();
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
  try {
    const p=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));
    return p.org===org&&p.actor===actor&&Number.isFinite(p.expires)&&p.expires>=now?p:null;
  }catch{return null}
}
