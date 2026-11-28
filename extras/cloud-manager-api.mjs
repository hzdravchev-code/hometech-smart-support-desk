import {readFileSync} from 'node:fs';
const base=process.env.SUPABASE_URL;
const publicKey=readFileSync(new URL('./public-key.txt',import.meta.url),'utf8').trim();
export async function managerApi(pool,req,send){
 const token=req.headers.authorization||'';
 if(!/^Bearer [^\s]+$/.test(token))return send(401,{});
 const auth=await fetch(base+'/auth/v1/user',{headers:{authorization:token,apikey:publicKey},signal:AbortSignal.timeout(6000)});
 if(!auth.ok)return send([401,403].includes(auth.status)?401:503,{});
 const {id}=await auth.json();const db=await pool.connect();
 try{
  await db.query('begin');
  await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
  const allowed=(await db.query('select smart_desk.is_manager() ok')).rows[0].ok;
  let code=200,data={actor:id};
  const rid=req.query.id,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  if(!allowed){code=403;data={}}
  else if(req.method==='GET'&&rid){
   if(!uuid.test(rid)){code=400;data={}}else{data=(await db.query('select smart_desk.manager_result($1) value',[rid])).rows[0].value;if(!data){code=404;data={}}}
  }else if(req.method==='POST'&&!rid){
   const d=req.body;
   if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host){code=403;data={}}
   else if(!req.headers['content-type']?.startsWith('application/json')||!uuid.test(d?.request)||!uuid.test(d?.session)||typeof d.question!=='string'||!d.question.trim()||d.question.length>900){code=400;data={}}
   else{code=(await db.query('select smart_desk.manager_submit($1,$2,$3) code',[d.request,d.session,d.question])).rows[0].code;data={}}
  }else if(req.method!=='GET'){code=405;data={}}
  await db.query('commit');return send(code,data);
 }catch(e){await db.query('rollback');throw e}finally{db.release()}
}
