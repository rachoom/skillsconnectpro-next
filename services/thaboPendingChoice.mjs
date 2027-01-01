// One-turn, short-lived UI context. Accept only a server-originated choice
// already constrained to the current organisation, and route through the
// existing deterministic review (not confirmation or model execution).
export function pendingTenantChoice(payload,org,now){
 if(payload?.reasonCode!=='TENANT_TEST_SCOPE_REQUIRED'||typeof payload.suggestedOperationCommand!=='string'||!/^Register a test tenant named [\p{L}][\p{L} ._-]{2,99}$/u.test(payload.suggestedOperationCommand))return null;
 return {org,command:payload.suggestedOperationCommand,expiresAt:now+5*60*1000};
}
export function resolvePendingTenantChoice(pending,org,question,now){
 if(!pending||pending.org!==org||pending.expiresAt<=now)return null;
 const q=String(question).trim().normalize('NFKC').toLowerCase().replace(/[.!?]+$/,'').replace(/[, ]+/g,' ');
 if(!/^(?:yes )?(?:the )?(?:test (?:one|tenant|record)|synthetic (?:one|tenant|record))(?: please)?$/.test(q))return null;
 return pending.command;
}

// Only structured, server-offered missing fields; never preserve arbitrary
// conversation text or turn an affirmative into an unreviewed write.
export function pendingWorkflowChoice(payload,org,now){
 const command=payload?.contextCommand;
 if(typeof command!=='string'||command.length>420||!(/^(?:find (?:one|two|three|[1-9]|10) available (?:electricians?|painters?|plumbers?) for [\p{L}\p{N} ._-]+ on \{date\}|email rental statement for [\p{L}\p{N} ._-]+ for \{month\})$/iu.test(command)))return null;
 return {org,command,expiresAt:now+5*60*1000};
}
export function resolvePendingWorkflowChoice(pending,org,question,now){
 if(!pending||pending.org!==org||pending.expiresAt<=now)return null;
 const q=String(question).trim().replace(/[.!?]$/,'');
 const m=q.match(/^(?:on |for )?(20\d{2})-(0[1-9]|1[0-2])(?:-([0-3]\d))?(?: please)?$/i);
 if(!m)return null;
 if(pending.command.endsWith('{month}')&&!m[3]){
  const month=['January','February','March','April','May','June','July','August','September','October','November','December'][Number(m[2])-1];
  return pending.command.replace('{month}',month+' '+m[1]);
 }
 if(pending.command.endsWith('{date}')&&m[3]){
  const date=m[1]+'-'+m[2]+'-'+m[3],d=new Date(date+'T00:00:00Z');
  if(Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date)return pending.command.replace('{date}',date);
 }
 return null;
}
