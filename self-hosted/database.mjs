import pg from 'pg';
import {createHash,timingSafeEqual} from 'node:crypto';
export const pool=new pg.Pool({host:'db',database:'smart_support',user:'ssd_exam_runtime',password:process.env.SSD_RUNTIME_PASSWORD,max:6,connectionTimeoutMillis:5000});
const digest=v=>createHash('sha256').update(v).digest();
export function authorized(req,header,secret){
 const value=req.headers[header];
 return typeof value==='string'&&typeof secret==='string'&&!!secret&&timingSafeEqual(digest(value),digest(secret));
}
export async function transaction(fn){
 const c=await pool.connect();
 try{await c.query('begin');const result=await fn(c);await c.query('commit');return result}
 catch(e){await c.query('rollback');throw e}finally{c.release()}
}
export async function intake(req,send,body){
 if(!authorized(req,'x-desk-ingest',process.env.DESK_INGEST_SECRET))return send(403,{});
 const d=await body(req,32768);
 const data=await transaction(async c=>{
  await c.query("select set_config('request.headers',$1,true)",[JSON.stringify({'x-desk-ingest':process.env.DESK_INGEST_SECRET})]);
  const r=(await c.query('select smart_desk.intake($1,$2,$3,$4,$5) result',[d.ticket_id,d.buyer,d.email,d.order_ref,d.body])).rows[0].result;
  if(r.code===201)await c.query("select smart_desk.process_ticket('test',$1,'{}')",[r.ticket]);
  return r;
 });
 return send(200,data);
}
