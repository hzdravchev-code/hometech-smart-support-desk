import {readObservation,visionPrompt} from './guard-inputs.mjs';
import {injection} from './policy.mjs';
import {createHmac,randomUUID} from 'node:crypto';
import {readFile,writeFile,unlink,link} from 'node:fs/promises';
import {pool} from './database.mjs';
import {body,same,google,chat} from './meter.mjs';
const mimes={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
const name=/^[a-f0-9-]{36}\.(?:png|jpg|webp)$/;
const dir=new URL('./uploads/',import.meta.url);
const max=5*1024*1024;
function proof(mode,path,exp,uid=''){
 return createHmac('sha256',process.env.DESK_INGEST_SECRET).update(['photo-v1',mode,path,exp,uid].join('|')).digest('hex');
}
function signed(mode,path,uid=''){
 const exp=Math.floor(Date.now()/1000)+(mode==='read'?120:600);
 return '/api/photo/'+mode+'/'+path+'?exp='+exp+'&sig='+proof(mode,path,exp,uid);
}
function valid(url,mode,path,uid=''){
 const exp=Number(url.searchParams.get('exp')),now=Math.floor(Date.now()/1000);
 return Number.isSafeInteger(exp)&&exp>=now&&exp<=now+605&&same(url.searchParams.get('sig'),proof(mode,path,exp,uid));
}
export function imageMatches(buf,mime){
 if(buf.length<16)return false;
 if(mime==='image/png')return buf.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&buf.toString('ascii',12,16)==='IHDR'&&buf.subarray(-8,-4).toString()==='IEND';
 if(mime==='image/jpeg')return buf[0]===255&&buf[1]===216&&buf[2]===255&&buf[buf.length-2]===255&&buf[buf.length-1]===217;
 return mime==='image/webp'&&buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP'&&buf.readUInt32LE(4)+8===buf.length&&['VP8 ','VP8L','VP8X'].includes(buf.toString('ascii',12,16));
}
export async function reservePhoto(req,send){
 let d;try{d=await body(req,2048)}catch{return send(400,{})}
 if(!d||!Object.hasOwn(mimes,d.mime)||!Number.isInteger(d.bytes)||d.bytes<1||d.bytes>max||typeof d.email!=='string'||typeof d.order_ref!=='string')return send(400,{});
 const path=randomUUID()+'.'+mimes[d.mime];
 const {rows}=await pool.query('select smart_desk.new_photo($1,$2,$3,$4,$5) ok',[path,d.order_ref,d.email,d.mime,d.bytes]);
 if(!rows[0].ok)return send(422,{});
 const stale=await pool.query("delete from smart_desk.photos where ticket is null and created_at<now()-interval '1 hour' returning path");
 await Promise.all(stale.rows.filter(row=>name.test(row.path)).map(row=>unlink(new URL(row.path,dir)).catch(()=>{})));
 return send(201,{path,upload:signed('write',path)});
}
export async function putPhoto(req,send,url,path){
 if(!name.test(path)||!valid(url,'write',path))return send(403,{});
 const {rows:[row]}=await pool.query("select mime,bytes from smart_desk.photos where path=$1 and state='new' and ticket is null",[path]);
 if(!row)return send(409,{});
 if(req.headers['content-type']!==row.mime)return send(415,{});
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>row.bytes||size>max)return send(413,{});chunks.push(chunk)}
 const bytes=Buffer.concat(chunks);if(size!==row.bytes||!imageMatches(bytes,row.mime))return send(415,{});
 const tmp=new URL(randomUUID()+'.tmp',dir),file=new URL(path,dir);
 await writeFile(tmp,bytes,{flag:'wx',mode:0o600});
 try{await link(tmp,file)}catch(e){if(e.code==='EEXIST')return send(409,{});throw e}finally{await unlink(tmp)}
 await pool.query("update smart_desk.photos set state='uploaded' where path=$1",[path]);return send(201,{});
}
export async function bindPhoto(path,order,email,ticket){
 if(typeof path!=='string'||!name.test(path))return false;
 return (await pool.query('select smart_desk.bind_photo($1,$2,$3,$4) ok',[path,order,email,ticket])).rows[0].ok;
}
export async function staffPhoto(req,res,send,url,path,uid){
 if(!uid)return send(401,{});
 if(!name.test(path)||!valid(url,'read',path,uid))return send(403,{});
 const row=(await pool.query("select mime from smart_desk.photos where path=$1 and ticket is not null",[path])).rows[0];
 if(!row)return send(404,{});
 const buf=await readFile(new URL(path,dir));res.writeHead(200,{'content-type':row.mime,'content-length':buf.length,'cache-control':'private,no-store','x-content-type-options':'nosniff'});res.end(buf);
}
export async function includePhotos(inbox,uid){
 const ids=inbox.rows.map(r=>r.id);if(!ids.length)return inbox;
 const result=await pool.query('select path,ticket,description,state from smart_desk.photos where ticket=any($1::uuid[])',[ids]);
 const photos=new Map(result.rows.map(p=>[p.ticket,p]));
 for(const row of inbox.rows){const ph=photos.get(row.id);if(ph)row.photo={url:signed('read',ph.path,uid),description:ph.description,state:ph.state}}
 return inbox;
}
export async function analyzePhoto(req,send){
 if(!same(req.headers['x-desk-ingest'],process.env.DESK_INGEST_SECRET))return send(403,{});
 const d=await body(req,1024);
 if(!name.test(String(d.path)))return send(400,{});
 const claim=await pool.query("update smart_desk.photos set state='analyzing' where path=$1 and ticket is not null and state='uploaded' returning ticket,mime",[d.path]);
 if(!claim.rowCount)return send(200,{description:(await pool.query('select description from smart_desk.photos where path=$1',[d.path])).rows[0]?.description||''});
 const row=claim.rows[0];
 try{
  const buf=await readFile(new URL(d.path,dir));
  const instruction=visionPrompt;
  const out=await google(chat,'generateContent',{contents:[{role:'user',parts:[{text:instruction},{inlineData:{mimeType:row.mime,data:buf.toString('base64')}}]}],generationConfig:{temperature:0,maxOutputTokens:420,responseMimeType:"application/json"}},row.ticket);
  const {unsafe,description}=readObservation(out.candidates?.[0]?.content?.parts);
  if(unsafe){
   await pool.query('select smart_desk.guard_photo_input($1,$2)',[row.ticket,d.path+' '+description]);
   throw Error('Photo requires human review');
  }
  await pool.query("update smart_desk.photos set state='analyzed',description=$2,analyzed_at=now() where path=$1",[d.path,description]);return send(200,{description});
 }catch{await pool.query("update smart_desk.photos set state='manual' where path=$1",[d.path]);return send(200,{description:''})}
}
export async function photoContext(ticket){
 const photo=(await pool.query('select path,state,description from smart_desk.photos where ticket=$1',[ticket])).rows[0];
 if(!photo)return {};
 if(photo.description&&injection(photo.description)){
  await pool.query('select smart_desk.guard_photo_input($1,$2)',[ticket,photo.path+' '+photo.description]);
  return {photoNeedsReview:true};
 }
 if(photo.state==='analyzed')return {photoDescription:photo.description};
 const response=await fetch('http://n8n:5678/webhook/ssd-photo-describe',{method:'POST',headers:{'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},body:JSON.stringify({path:photo.path}),signal:AbortSignal.timeout(65000)});
 const data=await response.json();return {photoDescription:data.description||'',photoNeedsReview:!data.description};
}
