import pg from 'pg';
import {managerApi} from './cloud-manager-api.mjs';
import {cloudReserve} from './cloud-photo-api.mjs';
import tls from 'node:tls';
import {readFileSync} from 'node:fs';
import {randomUUID,createHmac} from 'node:crypto';
import {dashboard} from './dashboard.mjs';
const pool=new pg.Pool({host:'aws-0-eu-west-1.pooler.supabase.com',port:5432,user:'ssd_vercel_web.your-project-ref',database:'postgres',password:process.env.DESK_DB_PASSWORD,max:2,idleTimeoutMillis:3000,connectionTimeoutMillis:5000,ssl:{rejectUnauthorized:true,ca:[...tls.rootCertificates,readFileSync(new URL('./supabase-ca.crt',import.meta.url),'utf8')]}});
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');const send=(s,d)=>res.status(s).json(d);
 try{
  const op=req.query.op;
  if(op==='manager')return await managerApi(pool,req,send);
  if(op==='inbox'&&req.method==='GET')return await dashboard(pool,req,send);
  if(req.method!=='POST')return send(405,{});
  if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send(403,{});
  if(op==='close'&&/^[a-f0-9-]{36}$/i.test(req.query.id||''))return await dashboard(pool,req,send,req.query.id);
  if(op==='photos')return await cloudReserve(pool,req,send,'https://your-project-ref.supabase.co',process.env.SUPABASE_PUBLISHABLE_KEY,process.env.DESK_DB_PASSWORD);
  if(op!=='tickets')return send(404,{});
  if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{});
  const d=req.body;if(!d||['buyer','email','order_ref','body'].some(k=>typeof d[k]!=='string'))return send(400,{});
  const buyer=d.buyer.trim(),email=d.email.trim(),order_ref=d.order_ref.trim(),body=d.body.trim();
  if(!buyer||buyer.length>100||email.length>254||!/^\S+@\S+\.\S+$/.test(email)||!/^HT-\d{5}$/i.test(order_ref)||!body||body.length>4000)return send(400,{});
  const ticket=randomUUID();
  const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0];
  const address=createHmac('sha256',process.env.DESK_DB_PASSWORD).update(ip).digest('hex');
  const result=(await pool.query(d.photo_path?'select smart_desk.submit_photo_ticket($1,$2,$3,$4) code':'select smart_desk.submit_public($1,$2,$3) code',d.photo_path?[ticket,address,{buyer,email,order_ref,body},d.photo_path]:[ticket,address,{buyer,email,order_ref,body}])).rows[0].code;
  if(result!==202)return send(result,{});
  const deadline=Date.now()+22000;
  while(Date.now()<deadline){
   await new Promise(resolve=>setTimeout(resolve,450));
   const {code}=(await pool.query('select smart_desk.public_result($1) code',[ticket])).rows[0];
   if(code)return send(code,code===201?{ticket}:{});
  }
  return send(503,{});
 }catch{return send(503,{})}
}
