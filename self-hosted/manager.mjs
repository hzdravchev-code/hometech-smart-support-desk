import {reviewManagerInput} from './guard-inputs.mjs';
import {pool} from './database.mjs';
import {body} from './meter.mjs';
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export async function canManage(actor){return !!actor&&(await pool.query('select 1 from smart_desk.manager_access where staff_id=$1',[actor])).rowCount===1}
export async function manager(req,send,actor){
 if(!actor)return send(401,{});
 if(!await canManage(actor))return send(403,{});
 if(req.method==='GET')return send(200,{actor});
 if(req.method!=='POST')return send(405,{});
 if(req.headers.origin!==process.env.APP_ORIGIN)return send(403,{});
 if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{});
 let d;try{d=await body(req,6000)}catch{return send(400,{})}
 if(!uuid.test(d?.request)||!uuid.test(d?.session)||typeof d.question!=='string'||!d.question.trim()||d.question.length>900)return send(400,{});
 if(await reviewManagerInput(pool,{...d,actor}))return send(200,{answer:'Въпросът е отделен за служебен преглед.'});
 const saved=await pool.query('insert into smart_desk.manager_requests(id,actor,sid) values($1,$2,$3) on conflict do nothing returning id',[d.request,actor,d.session]);
 if(!saved.rowCount)return send(409,{});
 const r=await fetch('http://n8n:5678/webhook/ssd-manager-chat',{method:'POST',headers:{'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},body:JSON.stringify({request:d.request,actor,session:d.session,question:d.question.trim()}),signal:AbortSignal.timeout(85000)});
 if(!r.ok)return send(503,{});
 const answer=(await r.json()).answer;return typeof answer==='string'&&answer.trim()?send(200,{answer:answer.slice(0,4800)}):send(503,{});
}
