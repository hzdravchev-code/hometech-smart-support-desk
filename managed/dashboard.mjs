import {readFileSync} from 'node:fs';
const base='https://your-project-ref.supabase.co';
const publicKey=process.env.SUPABASE_PUBLISHABLE_KEY;
export async function dashboard(pool,req,send,closeId){
 const token=req.headers.authorization||'';
 if(!/^Bearer [^\s]+$/.test(token))return send(401,{});
 const auth=await fetch(base+'/auth/v1/user',{headers:{authorization:token,apikey:publicKey},signal:AbortSignal.timeout(6000)});
 if(!auth.ok)return send([401,403].includes(auth.status)?401:503,{});
 const {id}=await auth.json();const db=await pool.connect();
 try{
  await db.query('begin');
  await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
  const staff=await db.query('select user_id from smart_desk.staff where user_id=$1',[id]);
  if(!staff.rowCount){await db.query('rollback');return send(403,{})}
  if(closeId){
   const {rows}=await db.query('select smart_desk.close_ticket($1) closed',[closeId]);
   await db.query('commit');return send(rows[0].closed?200:409,{closed:rows[0].closed})
  }
  const filters=new URL(req.url,'http://localhost').searchParams;
  const values=['status','department','urgency'].map(k=>(filters.get(k)||'').slice(0,60));
  const offset=Math.min(1000000,Math.max(0,Number.parseInt(filters.get('offset'),10)||0));
  const where="where ($1='' or status=$1) and ($2='' or department=$2) and ($3='' or urgency=$3)";
  const stats=(await db.query("select coalesce(department,'Неразпределени') department,coalesce(urgency,'Неопределена') urgency,count(*)::int n from public.ssd_tickets where status in ('New','Manual review','Waiting for approval','Approved') group by 1,2")).rows;
  const total=(await db.query('select count(*)::int n from public.ssd_tickets '+where,values)).rows[0].n;
  const rows=(await db.query('select id,order_number,message,customer_name,status,created_at,department,urgency,summary,rule,status_reason,draft_reply,final_reply,sentiment,sentiment_score,confidence,mail_state,refund_amount,review_comment,processed_by_contact from public.ssd_tickets '+where+' order by created_at desc,id limit 25 offset $4',[...values,offset])).rows;
  await db.query('commit');send(200,{rows,total,stats});
 }catch(e){await db.query('rollback');throw e}finally{db.release()}
}
