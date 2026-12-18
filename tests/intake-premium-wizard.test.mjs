import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=(file)=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const source=read('components/ProjectIntakeV2.tsx');
const css=read('components/IntakeVisualShell.module.css');

test('three-step request wizard uses matching premium icon illustrations',()=>{
 for(const name of ['maintenance','inspections','documents']){
  assert.match(source,new RegExp("'"+name+"'"));
 }
 assert.match(source,/data-intake-step-art/);
 assert.match(source,/images\/business\/icons\/\$\{stepIcons\[index\]\}\.webp/);
 assert.match(source,/data-intake-quickstart-icon[^>]*><NextImage src="\/images\/business\/icons\/maintenance\.webp"/);
 assert.match(source,/data-intake-brand-icon[^>]*><NextImage src="\/images\/business\/icons\/workspace\.webp"/);
 assert.match(source,/FormCard visualIcon="properties"/);
 assert.match(source,/FormCard visualIcon="team"/);
 assert.match(source,/FormCard visualIcon="documents"/);
});
test('cream and champagne headings apply to start and clarify stages without breaking copy',()=>{
 assert.match(source,/What do you <span data-intake-heading-accent>need done\?<\/span>/);
 assert.match(source,/Tell us <span data-intake-heading-accent>a little more\.<\/span>/);
 assert.match(css,/--intake-premium-cream:#f8f0e2/);
 assert.match(css,/--intake-premium-gold:#e8c16c/);
 assert.match(css,/data-intake-heading-accent/);
 assert.match(css,/data-intake-quickstart-copy/);
});
test('camera, photo chooser, microphone, assessment and submission remain the same functional actions',()=>{
 for(const code of ['onClick={toggleListening}',"cameraInputRef.current?.click()","galleryInputRef.current?.click()","onChange={handleImage}","void assessProject(false)","void assessProject(true)","void submitProject()",'data-intake-assurance','data-intake-photo-preview']){
  assert.ok(source.includes(code),code);
 }
 assert.match(source,/const progress = step === 'describe' \? 0 : step === 'clarify' \? 1 : 2/);
 assert.match(source,/data-intake-progress/);
 assert.match(source,/data-intake-continue/);
 assert.match(source,/aria-current=\{index === progress \? 'step' : undefined\}/);
});
test('dark/light themes, narrow phones, accessibility, safety warning and error borders are preserved',()=>{
 assert.match(css,/data-scp-theme='light'/);
 assert.match(css,/@media\(max-width:640px\)/);
 assert.match(css,/@media\(max-width:380px\)/);
 assert.match(css,/prefers-reduced-motion/);
 assert.match(css,/data-intake-main\] :is\(button,a,textarea,input,select\):focus-visible/);
 assert.match(css,/data-intake-consent\]\.border-red-500/);
 assert.match(css,/data-intake-question\]\.border-red-400/);
 assert.match(source,/data-intake-safety/);
 assert.match(source,/FieldError message=\{fieldErrors.consent\}/);
 assert.match(source,/disabled=\{isWorking\}/);
});
