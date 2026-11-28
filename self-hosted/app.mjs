import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {identity,login,logout} from './auth.mjs';
import {pool,intake} from './database.mjs';
import {body,modelRoute} from './meter.mjs';
import {work} from './work.mjs';
import {inbox} from './inbox.mjs';
const origin=process.env.APP_ORIGIN;
if(!origin?.startsWith('https://')||!process.env.DESK_WEBHOOK_SECRET)throw Error('Missing exam configuration');
const files=new Map(Object.entries({'/':'form.html','/login':'login.html','/staff':'staff.html','/staff.js':'staff.js','/login.js':'login.js','/app.css':'app.css','/desk.css':'desk.css','/form.js':'form.js'}));
const rates=new Map();
function accept(key,max){const now=Date.now();let r=rates.get(key);if(!r||r.until<=now){r={until:now+60000,count:0};rates.set(key,r)}return ++r.count<=max}
setInterval(()=>{for(const [k,v] of rates)if(v.until<Date.now())rates.delete(k)},60000).unref();
const watchers=new Set();
async function listen(){
 let db;
 try{db=await pool.connect();db.once('error',()=>{db.release(true);setTimeout(listen,4000).unref()});db.on('notification',()=>{for(const res of watchers)res.write('event: update\ndata: changed\n\n')});await db.query('listen ssd_changed')}
 catch{if(db)db.release(true);setTimeout(listen,4000).unref()}
}
listen();
async function events(req,res){
 res.writeHead(200,{'content-type':'text/event-stream','x-accel-buffering':'no'});res.write('event: update\ndata: connected\n\n');watchers.add(res);
 const t=setInterval(async()=>{try{if(!await identity(req))return res.end();res.write(': keepalive\n\n')}catch{res.end()}},20000);
 res.once('close',()=>{clearInterval(t);watchers.delete(res)});
}
async function submit(d,send){
 if(!d||['buyer','email','order_ref','body'].some(k=>typeof d[k]!=='string'))return send(400,{});
 const {buyer,email,order_ref,body:message}=d;
 if(!buyer.trim()||buyer.length>100||email.length>254||!/^\S+@\S+\.\S+$/.test(email)||!/^HT-\d{5}$/i.test(order_ref)||!message.trim()||message.length>4000)return send(400,{});
 const ticket=randomUUID();
 const r=await fetch('http://n8n:5678/webhook/hometech-smart-desk-intake-v1',{method:'POST',headers:{'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},body:JSON.stringify({buyer,email,order_ref,body:message,ticket_id:ticket,testMail:true}),signal:AbortSignal.timeout(25000)});
 if(r.status===422)return send(422,{});
 if(!r.ok)return send(502,{});
 const result=await r.json();return result.code===201&&result.ticket===ticket?send(201,{ticket}):send(502,{});
}
function server(internal){
 return http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://local'),path=url.pathname,isPost=req.method==='POST';
  const send=(code,value)=>{res.writeHead(code,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))};
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'");
  try{
   if(path==='/healthz'&&req.method==='GET'){await pool.query('select 1');return send(200,{ok:true})}
   if(internal){
    if(isPost&&path==='/internal/intake')return await intake(req,send,body);
    if(isPost&&path==='/internal/work')return await work(req,send);
    if(isPost&&path.startsWith('/v1'))return await modelRoute(req,res);
    return send(404,{});
   }
   if(isPost&&req.headers.origin&&req.headers.origin!==origin)return send(403,{});
   const peer=req.headers['x-real-ip']||req.socket.remoteAddress;
   if(isPost&&(path==='/api/tickets'||path==='/api/login')){
    if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{});
    if(!accept(path+':all',100)||!accept(path+':'+peer,path==='/api/login'?10:20))return send(429,{});
    let input;try{input=await body(req,32768)}catch{return send(400,{})}
    if(path==='/api/login')return send(await login(input,res)?200:401,{});
    return await submit(input,send);
   }
   if(path==='/api/logout'&&isPost){await logout(req,res);return send(200,{})}
   const close=/^\/api\/close\/([a-f\d-]{36})$/i.exec(path);
   if(path==='/staff'||path==='/api/inbox'||path==='/api/events'||close){
    const uid=await identity(req);
    if(!uid){if(path==='/staff'){res.writeHead(303,{location:'/login'});return res.end()}return send(401,{})}
    if(path==='/api/inbox'&&req.method==='GET')return send(200,await inbox(url.searchParams));
    if(path==='/api/events'&&req.method==='GET')return await events(req,res);
    if(close&&isPost){const r=await pool.query("update public.ssd_tickets set status='Closed',processed_by=$2 where id=$1 and status in ('Manual review','Auto-answered','Approved & sent','Rejected') and coalesce(mail_state,'')<>'sending'",[close[1],uid]);return send(r.rowCount?200:409,{closed:!!r.rowCount})}
   }
   const file=req.method==='GET'&&files.get(path);if(!file)return send(404,{});
   const mime=file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript';
   const data=await readFile(new URL(file,import.meta.url));res.writeHead(200,{'content-type':mime+'; charset=utf-8'});res.end(data);
  }catch(e){console.error('Operation failed',e.code||e.name);if(!res.headersSent)send(503,{});else res.end()}
 });
}
server(false).listen(3000,'0.0.0.0');server(true).listen(3264,'0.0.0.0');
