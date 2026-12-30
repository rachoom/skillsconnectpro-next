/** Only the already-authorised production agent pilot gets paid AI transcription.
 * This capability is not a grant to create or confirm any property record.
 * @param {{environment?:string,cloudEnabled?:string,scope?:string,userId?:string,organisationId?:string}} context
 */
export function propertyAgentCloudVoiceEnabled({environment,cloudEnabled,scope,userId,organisationId}){
 return environment==='production'&&cloudEnabled==='true'&&!!userId&&!!organisationId&&scope===userId+':'+organisationId;
}

/** @param {unknown} transcript */
export function reviewPropertyVoiceTranscript(transcript){
 if(typeof transcript!=='string'||!transcript.trim())return {text:'',error:'No speech captured. Try speaking again.'};
 const text=transcript.trim();
 if(text.length>500)return {text:'',error:'That instruction is longer than 500 characters. Please speak a shorter instruction; nothing was sent.'};
 return {text,error:''};
}

/** Browser results may contain repeated interim events. Only the complete final segments are retained.
 * @param {ArrayLike<{isFinal:boolean,0?:{transcript:string}}>} results
 */
export function finalPropertySpeech(results){
 return Array.from(results).filter(item=>item?.isFinal).map(item=>item[0]?.transcript?.trim()||'').filter(Boolean).join(' ');
}
