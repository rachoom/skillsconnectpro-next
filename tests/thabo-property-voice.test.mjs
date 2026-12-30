import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const input=readFileSync(new URL('../app/business/property/thabo-voice-input.tsx',import.meta.url),'utf8');
const portal=readFileSync(new URL('../app/business/property/property-portal.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../app/business/property/property.module.css',import.meta.url),'utf8');

test('Thabo Property Management has a microphone beside the existing editable request form',()=>{
 assert.match(portal,/import \{ThaboVoiceInput\} from '\.\/thabo-voice-input'/);
 assert.match(portal,/<ThaboVoiceInput disabled=\{thinking\|\|!!rentProposal\|\|!!operationProposal\} onTranscript=\{appendVoiceTranscript\}/);
 assert.match(portal,/setQuestion\(previous=>\[previous\.trim\(\),transcript\.trim\(\)\]/);
 assert.match(portal,/<textarea value=\{question\}/);
 assert.match(portal,/onSubmit=\{ask\}/);
 assert.match(css,/\.thaboVoiceInput/);
 assert.match(css,/\.thaboMicButton/);
});
test('speech captures final transcript only; it never automatically submits or confirms financial actions',()=>{
 assert.match(input,/window as SpeechBrowser/);
 assert.match(input,/webkitSpeechRecognition/);
 assert.match(input,/item\?\.isFinal/);
 assert.match(input,/onTranscript\(finalText\.join\(' '\)\)/);
 assert.match(input,/session\.abort\(\)/);
 assert.match(input,/disabled\|\|listening/);
 assert.doesNotMatch(input,/fetch\(|submitThabo\(|decideRent\(|\.click\(\)/);
 assert.match(input,/Check names, amounts and dates/);
});
test('speech input is accessible and provides supported-language selection and clear browser fallbacks',()=>{
 for(const locale of ['en-ZA','af-ZA','zu-ZA','st-ZA'])assert.ok(input.includes(locale),locale);
 for(const text of ['aria-pressed={listening}','aria-live="polite"','Speech recognition language','Speech recognition is handled by your browser','This browser does not support speech recognition'])assert.ok(input.includes(text),text);
 assert.match(input,/recognition\.onerror|session\.onerror/);
 assert.match(input,/session\.onend/);
 assert.match(css,/@media\(max-width:480px\)/);
});
