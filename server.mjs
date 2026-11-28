import {trackTicket} from './tracking.mjs';
import {body as readJSON} from './meter.mjs';
import http from 'node:http';
import {intake,pool} from './database.mjs';
import {dashboard} from './dashboard.mjs';
import {startIntakeWorker} from './worker.mjs';
import {work,modelRoute} from './work.mjs';
import {same,registerRetest} from './meter.mjs';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const routes=new Map([['/',['form.html','text/html']],['/staff',['staff.html','text/html']],['/app.css',['app.css','text/css']],['/form.js',['form.js','text/javascript']],['/staff.js',['staff.js','text/javascript']],['/supabase.js',['node_modules/@supabase/supabase-js/dist/umd/supabase.js','text/javascript']]]);
const limits=new Map();
routes.set('/track',['track.html','text/html']);routes.set('/track.js',['track.js','text/javascript']);
routes.set('/desk.css',['desk.css','text/css']);
setInterval(()=>{for(const [key,item] of limits) if(item.until<=Date.now()) limits.delete(key)},60000).unref();
function send(res,code,body){res.writeHead(code,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(body))}
async function submit(req,res){
 if(req.headers.origin && req.headers.origin!==('http://'+req.headers.host))return send(res,403,{});
 if(!req.headers['content-type']?.startsWith('application/json'))return send(res,415,{});
 const ip=req.socket.remoteAddress;let item=limits.get(ip);
 if(!item||item.until<=Date.now()){item={count:0,until:Date.now()+60000};limits.set(ip,item)}
 if(++item.count>30)return send(res,429,{});
 let size=0;const chunks=[];
 for await(const c of req){size+=c.length;if(size>32768)return send(res,413,{});chunks.push(c)}
 let data;try{data=JSON.parse(Buffer.concat(chunks))}catch{return send(res,400,{})}
 if(!data||['buyer','email','order_ref','body'].some(k=>typeof data[k]!=='string'))return send(res,400,{});
 const {buyer,email,order_ref,body}=data;
 if(!buyer.trim()||buyer.length>100||email.length>254||!/^\S+@\S+\.\S+$/.test(email)||!/^HT-\d{5}$/i.test(order_ref)||!body.trim()||body.length>4000)return send(res,400,{});
 const ticket_id=randomUUID();
 const testMail=same(req.headers['x-desk-evaluation'],process.env.DESK_WEBHOOK_SECRET);
 if(testMail&&req.headers['x-desk-run']==='four-live')registerRetest(ticket_id,order_ref,email,body);
 const reply=await fetch(process.env.N8N_URL,{method:'POST',headers:{'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},body:JSON.stringify({ticket_id,buyer,email,order_ref,body,testMail}),signal:AbortSignal.timeout(25000)});
 if(reply.status===422)return send(res,422,{});
 if(!reply.ok)return send(res,502,{});
 const result=await reply.json();
 if(result.code!==201||result.ticket!==ticket_id)return send(res,502,{});
 send(res,201,{ticket:ticket_id});
}
if(!process.env.N8N_URL||!process.env.DESK_WEBHOOK_SECRET)throw Error('Missing server configuration');
http.createServer(async(req,res)=>{
 res.setHeader('cache-control','no-store');res.setHeader('x-content-type-options','nosniff');
 res.setHeader('referrer-policy','no-referrer');
 res.setHeader('content-security-policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'self' https://your-project-ref.supabase.co wss://your-project-ref.supabase.co");
 try{
 const respond=(code,data)=>send(res,code,data);
 if(req.method==='POST'&&req.url.startsWith('/v1'))return await modelRoute(req,res);
 if(req.method==='POST'&&req.url==='/internal/work')return await work(req,respond);
 if(req.method==='POST'&&req.url==='/internal/intake')return await intake(req,respond);
 if(req.method==='GET'&&req.url.split('?')[0]==='/api/inbox')return await dashboard(pool,req,respond);
 const close=req.url.match(/^\/api\/close\/([a-f\d-]{36})$/i);
 if(req.method==='POST'&&close)return await dashboard(pool,req,respond,close[1]);
 if(req.method==='POST'&&req.url==='/api/track')return await trackTicket(pool,await readJSON(req,2048),req.socket.remoteAddress,process.env.DESK_INGEST_SECRET,respond);
 if(req.method==='POST'&&req.url==='/api/tickets')return await submit(req,res);
 if(req.method==='GET'&&req.url==='/config')return send(res,200,{url:'https://your-project-ref.supabase.co',key:process.env.SUPABASE_PUBLISHABLE_KEY});
 const page=req.method==='GET'&&routes.get(req.url);
 if(!page)return send(res,404,{});
 const bytes=await readFile(new URL(page[0],import.meta.url));res.writeHead(200,{'content-type':page[1]+'; charset=utf-8'});res.end(bytes);
 }catch{if(!res.headersSent)send(res,502,{});else res.end()}
}).listen(3264,'127.0.0.1');
startIntakeWorker().catch(()=>console.error('Public worker could not start'));
