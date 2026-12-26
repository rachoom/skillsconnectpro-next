// Fixed, bounded sample formats simplify validation in the browser and server.
export const maxVoiceSeconds = 25;
export const maxVoiceBytes = 16000 * 2 * maxVoiceSeconds;
export const maxSpeechCharacters = 1400;
/** @param {Uint8Array} pcm @param {number} sampleRate */
export function pcmWav(pcm, sampleRate) {
  if (!pcm.byteLength || pcm.byteLength % 2 || ![16000,24000].includes(sampleRate)) throw new Error('Invalid PCM audio.');
  const wav = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(wav.buffer);
  const write = (/** @type {number} */ offset, /** @type {string} */ text) => {
    for (let i=0; i<text.length; i++) wav[offset+i] = text.charCodeAt(i);
  };
  write(0,'RIFF'); view.setUint32(4,36+pcm.byteLength,true); write(8,'WAVE'); write(12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true); view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true); view.setUint16(34,16,true); write(36,'data');
  view.setUint32(40,pcm.byteLength,true); wav.set(pcm,44);
  return wav;
}
