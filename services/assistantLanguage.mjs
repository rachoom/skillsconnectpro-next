// Keep the auto mode instruction independent of any heuristic: the model
// understands the latest message and code-switches naturally.
/** @typedef {'auto'|'en-ZA'|'zu-ZA'|'st-ZA'} AssistantLanguage */
/** @param {unknown} value @returns {AssistantLanguage} */
export function readAssistantLanguage(value) {
  return value === 'en-ZA' || value === 'zu-ZA' || value === 'st-ZA' ? value : 'auto';
}
/** @param {AssistantLanguage} language */
export function assistantLanguageInstruction(language) {
  const selection = language === 'zu-ZA' ? 'The selected language overrides auto detection. Reply in natural South African isiZulu.'
    : language === 'st-ZA' ? 'The selected language overrides auto detection. Reply in natural South African Sesotho.'
    : language === 'en-ZA' ? 'The selected language overrides auto detection. Reply in South African English.'
    : 'Identify the language of the latest user message. Reply in that language, including isiZulu, Sesotho and naturally code-switched South African speech. If the user explicitly asks to change language, honour that request.';
  return selection + ' Understand the entire message, including non-English words. Preserve locations, amounts in rand, safety advice and corrections. Never assume that an unfamiliar language means the user asks to join or book. Ask one clarification in the same language if uncertain. For marketplace tools only, translate the confirmed job description into clear English for trade matching, preserving all facts and constraints; never translate the user-facing reply into English just because tool results are English.';
}
// Limited cues ONLY for choosing an honest outage notice, not for model selection.
// A mixed-language message gets a local-language notice when clear cues exist.
/** @param {AssistantLanguage} language @param {string} [text] */
export function guidedLanguage(language, text = '') {
  if (language !== 'auto') return language;
  if (/\b(sawubona|ngidinga|ngifuna|ngicela|amanzi|ugesi|yami|ungangisiza|ekuseni|ayishisi|uphahla)\b/i.test(text)) return 'zu-ZA';
  if (/\b(dumela|ke hloka|ke batla|ke kopa|metsi|motlakase|mohiri|tjhelete|marulelo|jwang|mosebetsi)\b/i.test(text)) return 'st-ZA';
  return 'en-ZA';
}
/** @param {AssistantLanguage} language @param {string} text */
export function localizedOutage(language, text) {
  const selected = guidedLanguage(language, text);
  if (selected === 'zu-ZA') return 'Uxolo, isevisi ye-AI ayitholakali okwamanje. Angikwazi ukuhlaziya isicelo sakho manje. Ungaphinda uzame noma uqhubeke nesicelo sakho.';
  if (selected === 'st-ZA') return 'Tshwarelo, tshebeletso ya AI ha e fumanehe hona jwale. Ha ke kgone ho hlahloba kopo ya hao hona jwale. Leka hape kapa o tswele pele ka kopo ya hao.';
  return null;
}
