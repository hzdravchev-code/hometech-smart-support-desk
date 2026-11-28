import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {remaining,modelRoute,chat} from './meter.mjs';

assert.equal(remaining(),50);
const db=new DatabaseSync(new URL('./.local/ai.sqlite',import.meta.url));
const fakeResponse={candidates:[{content:{parts:[{text:'Synthetic result'}]}}]};
let calls=0;
globalThis.fetch=async()=>{calls++;return Response.json(fakeResponse)};
process.env.DESK_RELAY_SECRET='synthetic-regression-only';
async function run(text){
 const req=Readable.from([Buffer.from(JSON.stringify({contents:[{role:'user',parts:[{text}]}]}))]);
 req.url='/v1beta/models/'+chat+':generateContent';req.headers={'x-goog-api-key':process.env.DESK_RELAY_SECRET};
 let status=0;await modelRoute(req,{writeHead(code){status=code},end(){}});return status;
}
assert.equal(await run('SSD history reference from a different conversation.'),200);
assert.equal(db.prepare('select ticket from calls').get().ticket,'self-hosted-n8n-relay');
assert.equal(remaining(),49);
for(let i=0;i<49;i++)db.prepare("insert into calls(model,op,ticket) values('synthetic','test','other')").run();
assert.equal(await run('Another billing group'),400);
assert.equal(calls,1);assert.equal(remaining(),0);
db.close();
console.log('A1 caps the whole deployment at 50 and retains the server-side billing identity.');
