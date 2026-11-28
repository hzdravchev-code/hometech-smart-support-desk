// The actual historic v1 system instruction remains in prompts-v1.mjs.
import {system} from './prompts-v1.mjs';
export const groundedSystem=system.replace('Use the HomeTech handbook retrieval tool to read the matching numbered excerpts.','The input already includes the numbered excerpts retrieved by the HomeTech vector search. Read them directly. Use the handbook tool only if you need to re-read them. When the excerpts suffice, immediately return the JSON object as your final answer. Do not call a tool to format your answer.');
export function parseDraft(value){
 if(typeof value==='object'&&value!==null)return value;
 const raw=String(value??'').trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'');
 return JSON.parse(raw)
}
