import {same,body} from './meter.mjs';
import {pool} from './database.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export async function internalReply(req,send){
  if(!same(req.headers['x-desk-ingest'],process.env.DESK_INGEST_SECRET))return send(403,{});
  const data=await body(req,32768);
  if(!uuid.test(data?.ticket)||!uuid.test(data?.request))return send(400,{});
  let result;
  if(data.action==='reserve'&&uuid.test(data.actor)&&typeof data.reply==='string'){
    result=await pool.query('select smart_desk.reserve_staff_reply($1,$2,$3,$4) result',[data.ticket,data.actor,data.reply,data.request]);
  }else if(data.action==='accept'&&typeof data.messageId==='string'){
    result=await pool.query('select smart_desk.accept_staff_reply($1,$2,$3,$4) result',[data.ticket,data.request,data.messageId,String(data.execution||'')]);
  }else return send(400,{});
  return send(200,result.rows[0].result);
}
export async function editedReply(req,send,ticket,actor){
  if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{});
  let data;try{data=await body(req,24576)}catch{return send(400,{})}
  if(!uuid.test(ticket)||!uuid.test(data?.request)||typeof data.reply!=='string'||!data.reply.trim()||Array.from(data.reply).length>3000)return send(400,{});
  const response=await fetch('http://n8n:5678/webhook/ssd-staff-edited-reply',{
    method:'POST',redirect:'error',headers:{'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},
    body:JSON.stringify({ticket,actor,request:data.request,reply:data.reply.trim()}),signal:AbortSignal.timeout(35000)
  });
  const result=await response.json().catch(()=>({}));
  const code=result.code;
  if(![200,202,400,403,404,409].includes(code)||response.status!==code||code===200&&!result.accepted)return send(502,{});
  return send(code,{accepted:result.accepted===true});
}
