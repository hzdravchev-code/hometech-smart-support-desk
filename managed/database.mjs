import pg from 'pg';
import {readFileSync} from 'node:fs';
import {timingSafeEqual,createHash} from 'node:crypto';
import tls from 'node:tls';
const pool=new pg.Pool({host:'aws-0-eu-west-1.pooler.supabase.com',port:5432,user:'ssd_exam_runtime.your-project-ref',database:'postgres',password:process.env.DESK_DB_PASSWORD,max:3,connectionTimeoutMillis:8000,ssl:{rejectUnauthorized:true,ca:[...tls.rootCertificates,readFileSync(process.env.DESK_CA,'utf8')]}});
const base='https://your-project-ref.supabase.co';
const publishable=readFileSync(new URL('public-key.txt',import.meta.url),'utf8').trim();
const digest=v=>createHash('sha256').update(v||'').digest();
async function inTransaction(operation){const db=await pool.connect();try{await db.query('begin');const value=await operation(db);await db.query('commit');return value}catch(e){await db.query('rollback');console.error('Database operation failed',e.code);throw e}finally{db.release()}}
export async function intake(req,send){
 const secret=req.headers['x-desk-ingest'];
 if(!secret||!timingSafeEqual(digest(secret),digest(process.env.DESK_INGEST_SECRET)))return send(403,{});
 const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>32768)return send(413,{});chunks.push(c)}
 let d;try{d=JSON.parse(Buffer.concat(chunks))}catch{return send(400,{})}
 const data=await inTransaction(async db=>{
 await db.query("select set_config('request.headers',$1,true)",[JSON.stringify({'x-desk-ingest':secret})]);
 const result=await db.query('select smart_desk.intake($1,$2,$3,$4,$5) as result',[d.ticket_id,d.buyer,d.email,d.order_ref,d.body]);return result.rows[0].result;
 });if(data.code===201&&d.testMail===true)await pool.query("select smart_desk.process_ticket('test',$1,'{}')",[data.ticket]);send(200,data)
}
export async function inbox(req,send){
 if(!/^Bearer [^\s]+$/.test(req.headers.authorization||''))return send(401,{});
 const r=await fetch(base+'/auth/v1/user',{headers:{authorization:req.headers.authorization,apikey:publishable},signal:AbortSignal.timeout(6000)});
 if(!r.ok)return send(r.status===401||r.status===403?401:503,{});
 const user=await r.json();
 const rows=await inTransaction(async db=>{
 await db.query("select set_config('request.jwt.claim.sub',$1,true)",[user.id]);
 if(!(await db.query('select user_id from smart_desk.staff where user_id=$1',[user.id])).rowCount)return null;
 return (await db.query('select id,order_number,message,customer_name,status,created_at,department,urgency,summary,rule,status_reason,draft_reply,final_reply,sentiment,sentiment_score,confidence,mail_state from public.ssd_tickets order by created_at desc limit 100')).rows;
 });send(rows?200:403,rows??{})
}
export {pool};
