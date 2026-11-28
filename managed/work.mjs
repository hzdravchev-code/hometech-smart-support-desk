import {indexPlan} from './native-index.mjs';
import {errorJournal} from './error-journal.mjs';
import {lookupCloudPhoto} from './cloud-photo-work.mjs';
import {pool} from './database.mjs';
import {same,body,modelRoute,indexBook,retrieve} from './meter.mjs';
import {injection} from './policy.mjs';
import {detectLanguage} from './language.mjs';
import {remaining} from './meter.mjs';
const incidents=errorJournal(new URL('./.local/ai.sqlite',import.meta.url),(key,event)=>
 pool.query('select smart_desk.record_incident($1,$2,$3)',[key,event.ticket,event]));
setInterval(()=>incidents.flush().catch(()=>{}),30000).unref();
export async function operation(op,id,d={}){const r=await pool.query('select smart_desk.process_ticket($1,$2,$3) result',[op,id,d]);return r.rows[0].result}
export async function work(req,send){
 if(!same(req.headers['x-desk-ingest'],process.env.DESK_INGEST_SECRET))return send(403,{});
 const d=await body(req);
 if(d.op==='index-plan')return send(200,await indexPlan(pool));
 if(d.op==='index')return send(200,await indexBook(pool));
 if(d.op==='context'){
 const ctx=await operation('context',d.ticket);
 if(ctx.status!=='New')return send(200,{process:false});
 if(injection(ctx.message)){await operation('guard',d.ticket,{reason:'Инструкции за подмяна на ролята или правилата.',execution:d.execution});return send(200,{process:false,ticket:d.ticket})}
 if(!remaining(d.ticket)){await pool.query('select smart_desk.defer_ticket($1,$2,$3)',[d.ticket,'Изчерпан изпитен лимит за AI.',d.execution]);return send(200,{process:false,ticket:d.ticket})}
 const photo=await lookupCloudPhoto(d.ticket);if(photo.photoNeedsReview){await pool.query('select smart_desk.defer_ticket($1,$2,$3)',[d.ticket,'Снимката изисква преглед от служител.',String(d.execution||'')]);return send(200,{process:false,ticket:d.ticket})}return send(200,{...ctx,...photo,detectedLanguage:detectLanguage(ctx.message),process:true});
 }
 if(d.op==='sources'){const ctx=await operation('context',d.ticket);return send(200,{sources:await retrieve(pool,ctx)})}
 if(d.op==='review'){
 const form=d.form||{};const decision=form['Решение'];const edited=String(form['Редактиран отговор']||'').trim().slice(0,3000);
 if(!['Одобри','Откажи'].includes(decision))return send(400,{});
 return send(200,await operation('review',d.ticket,{decision,edited,comment:String(form['Коментар']||'').slice(0,2000)}));
 }
 if(!['finish','claim','sent','error'].includes(d.op))return send(400,{});
 if(d.op==='error'){
  incidents.enqueue(d.ticket,d.data||{});
  try{await incidents.flush()}catch{return send(202,{queued:true})}
  return send(200,{recorded:true});
 }
 return send(200,await operation(d.op,d.ticket||null,d.data||{}))
}
export {modelRoute};
