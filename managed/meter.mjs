import {handbookEmbeddings} from './native-index.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
const db=new DatabaseSync(new URL('./.local/ai.sqlite',import.meta.url));
db.exec('create table if not exists calls(id integer primary key, at text default current_timestamp, model text, op text, ticket text, usage text, status integer);create table if not exists retrieval(ticket text primary key,sources text not null);');
const endpoint='http://127.0.0.1:5678/webhook/ssd-exam-provider';
export const chat='gemini-3.5-flash-lite',embed='gemini-embedding-001';
db.exec('create table if not exists exam_retest(ticket text primary key, scenario integer not null)');
const retestCases=JSON.parse(readFileSync(new URL('./excel-cases.json',import.meta.url))).filter(c=>[2,3,6,10].includes(c.id));
export function registerRetest(ticket,order,email,message){
 const c=retestCases.find(c=>c.order===order&&c.email===email&&c.message===message);
 if(c)db.prepare('insert into exam_retest(ticket,scenario) values(?,?)').run(ticket,c.id);
}
db.exec('create table if not exists exam_public(ticket text primary key)');
db.exec('create table if not exists manager_test_limits(ticket text primary key, ceiling integer not null)');

export function registerPublic(ticket){db.prepare('insert or ignore into exam_public values(?)').run(ticket)}
function allowance(ticket){
 if(ticket&&db.prepare('select 1 from exam_public where ticket=?').get(ticket))return {limit:60,usage:'select count(*) from calls join exam_public using(ticket)'};
 return {limit:ticket&&db.prepare('select 1 from exam_retest where ticket=?').get(ticket)?80:60,usage:'select count(*) from calls where ticket is null or ticket not in (select ticket from exam_public)'};
}
export function remaining(ticket){const {limit,usage}=allowance(ticket);return Math.max(0,limit-db.prepare('select ('+usage+') as n').get().n)}
const hash=s=>createHash('sha256').update(s||'').digest();
export function same(a,b){return typeof a==='string'&&typeof b==='string'&&timingSafeEqual(hash(a),hash(b))}
export async function body(req,max=262144){let n=0;const chunks=[];for await(const chunk of req){n+=chunk.length;if(n>max)throw Error('Input too large');chunks.push(chunk)}return JSON.parse(Buffer.concat(chunks))}
export async function google(model,op,input,ticket){
 if(!((model===chat&&op==='generateContent')||(model===embed&&['embedContent','batchEmbedContents'].includes(op))))throw Error('Unknown model operation');
 const {limit,usage}=allowance(ticket);
 const testCap=ticket&&db.prepare('select ceiling from manager_test_limits where ticket=?').get(ticket)?.ceiling;
 if(testCap && db.prepare('select count(*) n from calls where ticket=?').get(ticket).n>=testCap)throw Error('Manager test limit reached');
 const row=db.prepare('insert into calls(model,op,ticket) select ?,?,? where ('+usage+')<? returning id').get(model,op,ticket||null,limit);
 if(!row)throw Error('Exam AI limit reached');
 const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},body:JSON.stringify({model,op,input}),signal:AbortSignal.timeout(60000)});
 const data=await r.json();const status=data?.statusCode||r.status;const output=data?.body??data;
 db.prepare('update calls set status=?,usage=? where id=?').run(status,JSON.stringify(output.usageMetadata||{}),row.id);
 if(status!==200||(!output.candidates&&!output.embeddings&&!output.embedding))throw Error('Provider response '+status+' '+String(output?.error?.message||'').split('?')[0].slice(0,200));
 return output;
}
function relayBudget(){
 const key='public-n8n-relay';
 registerPublic(key);
 return key;
}
export async function modelRoute(req,res){
 const url=new URL(req.url,'http://localhost');if(!same(req.headers['x-goog-api-key']||url.searchParams.get('key'),process.env.DESK_RELAY_SECRET)){res.writeHead(403);res.end();return}
 if(url.pathname==='/v1beta/models/gemini-embedding-001:batchEmbedContents'){
  try{
   const {pool}=await import('./database.mjs');
   const output=await handbookEmbeddings(pool,await body(req),input=>google(embed,'batchEmbedContents',input,relayBudget()));
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(output));
  }catch{res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({error:{code:400,message:'Handbook embedding request failed'}}))}
  return;
 }
 const match=url.pathname.match(/^\/v1(?:beta)?\/models\/([\w.-]+):(streamGenerateContent|generateContent)$/);
 if(!match){res.writeHead(404);res.end();return}
 try{const data=await body(req);const budget=relayBudget();
 const out=await google(match[1],'generateContent',data,budget);if(match[2]==='streamGenerateContent'){res.writeHead(200,{'content-type':'text/event-stream'});res.end('data: '+JSON.stringify(out)+'\n\n')}else{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(out))}}
 catch(e){console.error(e.message);res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({error:{code:400,message:'Model request failed; consult local usage journal.'}}))}
}
export async function indexBook(pool){
 const docs=JSON.parse(readFileSync(new URL('./handbook.json',import.meta.url)));
 const old=(await pool.query('select id,section,content from smart_desk.kb_documents order by id')).rows;
 const changed=docs.filter(d=>!old.some(x=>x.id===d.id&&x.section===d.section&&x.content===d.content));if(!changed.length)return {indexed:0,total:old.length};
 const requests=changed.map(d=>({model:'models/'+embed,content:{parts:[{text:d.section+'\n'+d.content}]},taskType:'RETRIEVAL_DOCUMENT',outputDimensionality:768}));
 const {embeddings}=await google(embed,'batchEmbedContents',{requests});if(embeddings?.length!==changed.length)throw Error('Missing embeddings');
 const c=await pool.connect();try{await c.query('begin');for(const [i,d] of changed.entries()){if(embeddings[i].values?.length!==768)throw Error('Embedding dimension');await c.query('insert into smart_desk.kb_documents(id,section,content,source,embedding) values($1,$2,$3,$4,$5) on conflict(id) do update set section=excluded.section,content=excluded.content,embedding=excluded.embedding',[d.id,d.section,d.content,'HomeTech · Приложение А',JSON.stringify(embeddings[i].values)])}await c.query('commit')}catch(e){await c.query('rollback');throw e}finally{c.release()}return {indexed:changed.length,total:docs.length}
}
export async function retrieve(pool,ctx){
 const cached=db.prepare('select sources from retrieval where ticket=?').get(ctx.ticket);if(cached)return JSON.parse(cached.sources);
 const {embedding}=await google(embed,'embedContent',{model:'models/'+embed,content:{parts:[{text:ctx.product+' '+ctx.message}]},taskType:'RETRIEVAL_QUERY',outputDimensionality:768},ctx.ticket);
 const {rows}=await pool.query('select * from smart_desk.search_handbook($1)',[JSON.stringify(embedding.values)]);
 if(!rows.length)throw Error('Empty handbook');
 const policyRows=(await pool.query('select id,section,content from smart_desk.kb_documents where id in (3,4,10) order by id')).rows;
 for(const row of policyRows)if(!rows.some(s=>s.id===row.id))rows.push(row);
 db.prepare('insert or replace into retrieval values(?,?)').run(ctx.ticket,JSON.stringify(rows));return rows
}
