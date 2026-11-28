import {reviewManagerInput} from './guard-inputs.mjs';
import {pool} from './database.mjs';
import {registerPublic} from './meter.mjs';
let busy=false;
export function startManagerWorker(){
 setInterval(async()=>{
  if(busy)return;busy=true;
  try{
   const job=(await pool.query('select * from smart_desk.take_manager_job()')).rows[0];if(!job?.id)return;
   let answer=null;
   try{
    if(await reviewManagerInput(pool,{request:job.id,actor:job.actor,question:job.question})){
     answer='Въпросът е отделен за служебен преглед.';
     return;
    }
    registerPublic(job.id);
    const r=await fetch('http://127.0.0.1:5678/webhook/ssd-manager-chat',{method:'POST',headers:{'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},body:JSON.stringify({actor:job.actor,session:job.session_id,request:job.id,question:job.question}),signal:AbortSignal.timeout(85000)});
    if(r.ok){const result=await r.json();if(typeof result.answer==='string')answer=result.answer}
   }finally{await pool.query('select smart_desk.finish_manager_job($1,$2)',[job.id,answer])}
  }catch(e){console.error('manager-worker',e.code||e.name)}finally{busy=false}
 },2500).unref();
}
