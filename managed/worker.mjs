import {pool} from './database.mjs';
import {registerPublic} from './meter.mjs';

export async function startIntakeWorker(){
 let busy=false;
 async function drain(){
  if(busy)return;busy=true;
  try{
   for(;;){
    const job=(await pool.query('select * from smart_desk.take_public()')).rows[0];
    if(!job)break;
    let code=201;
    if(!job.existing){
     registerPublic(job.id);
     const r=await fetch(process.env.N8N_URL,{method:'POST',headers:{'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},body:JSON.stringify({...job.payload,ticket_id:job.id,testMail:true}),signal:AbortSignal.timeout(15000)});
     const data=await r.json();
     code=r.status===422?422:r.ok&&data.code===201&&data.ticket===job.id?201:502;
    }
    await pool.query('select smart_desk.finish_public($1,$2)',[job.id,code]);
   }
  }catch(e){console.error('Public queue',e.code||e.name)}finally{busy=false}
 }
 const timer=setInterval(drain,8000);timer.unref();
 async function listen(){let listener;
  try{listener=await pool.connect();listener.once('error',()=>{listener.release(true);setTimeout(listen,5000).unref()});
   listener.on('notification',drain);await listener.query('listen ssd_public_intake');await drain()
  }catch{if(listener)listener.release(true);setTimeout(listen,5000).unref()}
 }
 await listen();
}
