import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assistantPersonalName,assistantDisplayName,assistantAvatar,assistantIdentityInstruction,isAssistantIdentityQuestion,assistantIdentityReply} from '../services/assistantIdentity.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('one truthful Thabo identity for all SCP assistant contexts',()=>{
 assert.equal(assistantPersonalName,'Thabo');assert.match(assistantDisplayName,/Thabo.*Intelligent AI Assistant/);
 assert.match(assistantIdentityInstruction,/not a human employee/);
 for(const q of ["What's your name?","Who are you?","What should I call you?","Are you Thabo?","Are you a real person?"])assert.equal(isAssistantIdentityQuestion(q),true,q);
 for(const q of ['Find a plumber','Tell me the provider name','What is your name and can you estimate painting?'])assert.equal(isAssistantIdentityQuestion(q),false,q);
 for(const scope of ['marketplace','business','property'])assert.match(assistantIdentityReply(scope),/I'm Thabo,.*AI assistant/);
});
test('the persona reaches text, voice, photo, specialist and guided paths',()=>{
 assert.match(read('services/marketplaceAssistant.ts'),/assistantIdentityInstruction/);
 assert.match(read('services/liveAssistant.ts'),/systemInstruction:.*assistantInstructions/);
 assert.match(read('app/api/assistant/conversation/route.ts'),/assistantIdentityInstruction/);
 for(const p of ['app/api/business/assistant/route.ts','app/api/business/property/assistant/route.ts','services/marketplaceAssistantTools.ts'])assert.match(read(p),/assistantIdentityReply/);
});
test('Thabo avatar exists and the homepage uses it with the conversational assistant',()=>{
 assert.ok(readFileSync(new URL('../public'+assistantAvatar,import.meta.url)).length>1000);
 const landing=read('components/PremiumLanding.tsx');assert.match(landing,/heroAssistantIcon.*ThaboAvatar/);
 assert.match(read('components/LiveMarketplaceAssistant.tsx'),/role==='Assistant'\?assistantPersonalName:role/);
});
