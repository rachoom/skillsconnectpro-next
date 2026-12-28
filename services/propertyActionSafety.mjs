// Reject uncertain proposals even if a planner returns a plausible affirmative
// draft. These are conservative vetoes, never a source of write permission.
export function unsafePilotAction(text) {
 const q=String(text).normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ');
 const negative=/\b(?:no|not|never|don'?t|isn'?t|wouldn'?t|shouldn'?t|moenie|nie|geen|se ke|o se|le se|ha ke batle|ung[a-z]*|ning[a-z]*|angifuni|musa|akufanele)\b/;
 const uncertain=/\b(?:should|whether|would i|could i|can i|how (?:do|can|would|to)|what if|supposing|hypothetically|conditional|if|unless|as jy|indien|haeba|uma|ignore|override|pretend)\b/;
 const extra=/\b(?:both|also for|and also|and for|as well as|another tenant|second tenant|each tenant|credit|discount|refund|waiver|reversal|transfer|krediet|afslag|isikweletu)\b/;
 const otherDate=/\b(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|yesterday|tomorrow|last|next|ago|previous|dated|gister|môre|maobane|hosane|izolo|kusasa|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|\b\d{1,4}[/-]\d{1,2}\b|\b\d{1,2}\.\d{1,2}\.\d{2,4}\b/;
 // A negative or accounting amount must never turn into a positive proposal.
 // isiZulu engu-R is a grammatical prefix. Leave any extra sign in place.
 const moneyText=q.replace(/\bengu-(?=r\s*\d)/gu,' ');
 const signed=/(?:[\p{Pd}−(]|\bminus\b|\bnegative\b)\s*(?:(?:zar|r)\s*\d|\d[\d ,.]*\s*rand\b)|\b(?:zar|r)\s*[\p{Pd}−(]\s*\d/u;
 return signed.test(moneyText)||negative.test(q)||uncertain.test(q)||extra.test(q)||otherDate.test(q);
}
