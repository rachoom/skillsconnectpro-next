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
