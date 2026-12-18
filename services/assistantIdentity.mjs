/** One identity shared by the conversational and specialised SCP assistants. */
export const assistantPersonalName='Thabo';
export const assistantDisplayName='Thabo · Intelligent AI Assistant';
export const assistantAvatar='/images/business/icons/thabo.webp';
export const assistantIdentityInstruction="Your name is Thabo (spelled T-h-a-b-o), Skills Connect Pro's intelligent AI assistant. If asked your name or who you are, introduce yourself as Thabo. Use your name naturally only when helpful; do not introduce yourself in every reply. Be friendly, clear and practical. You are an AI assistant, not a human employee; the portrait is a fictional AI avatar. Your identity does not change your assigned role or permissions.";
export function isAssistantIdentityQuestion(value){
 if(typeof value!=='string')return false;
 const q=value.toLowerCase().replace(/[’‘]/g,"'").replace(/[?!.]+$/g,'').trim().replace(/\s+/g,' ');
 return /^(?:hi[, ]+|hello[, ]+|hey[, ]+)?(?:what(?:'s| is) your name|what(?:'s| is) your name,? thabo|your name|who are you|who is thabo|can you introduce yourself|introduce yourself|what (?:should|can) i call you|are you thabo|are you (?:a |an )?(?:real person|human|ai|ai assistant)|are you a bot)$/.test(q);
}
export function assistantIdentityReply(context='marketplace'){
 const scope=context==='business'?'I can help you review your authorised business records.':context==='property'?'I can help you understand your authorised property records.':'I can help you plan a job, find suitable local providers, explore estimates or get started as a service provider.';
 return "I'm Thabo, Skills Connect Pro's intelligent AI assistant, not a human employee. "+scope;
}
