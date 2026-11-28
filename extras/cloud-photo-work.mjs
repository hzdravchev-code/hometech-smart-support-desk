import {readObservation,visionPrompt} from './guard-inputs.mjs';
import {injection} from './policy.mjs';
import {readFileSync} from 'node:fs';
import {pool} from './database.mjs';
import {google,chat,same,body} from './meter.mjs';
const base=process.env.SSD_STORAGE_URL;
const key=readFileSync(new URL('./public-key.txt',import.meta.url),'utf8').trim();
let token='',until=0;
async function reader(){
 if(token&&until>Date.now()+30000)return token;
 const r=await fetch(base+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'content-type':'application/json'},body:JSON.stringify({email:process.env.SSD_STORAGE_READER_EMAIL,password:process.env.SSD_STORAGE_READER_PASSWORD}),signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('Photo reader sign-in failed');
 const data=await r.json();token=data.access_token;until=Date.now()+Math.min(Number(data.expires_in)||0,3600)*1000;return token;
}
export async function cloudAnalyze(req,send){
 if(!same(req.headers['x-desk-ingest'],process.env.DESK_INGEST_SECRET))return send(403,{});
 const d=await body(req,2048);if(!/^[a-f0-9-]{36}\.(png|jpg|webp)$/.test(d?.path||''))return send(400,{});
 const {rows:[ph]}=await pool.query("update smart_desk.cloud_photos set analysis_state='analyzing' where path=$1 and ticket is not null and analysis_state='new' returning mime,bytes,ticket",[d.path]);
 if(!ph)return send(200,{description:(await pool.query('select description from smart_desk.cloud_photos where path=$1',[d.path])).rows[0]?.description||''});
 try{
  const r=await fetch(base+'/storage/v1/object/authenticated/ssd-exam-photos/'+d.path,{headers:{apikey:key,authorization:'Bearer '+await reader()},signal:AbortSignal.timeout(20000)});
  if(!r.ok||r.headers.get('content-type')?.split(';')[0]!==ph.mime)throw Error('Private photo unavailable');
  const data=Buffer.from(await r.arrayBuffer());if(data.length!==ph.bytes||data.length>5242880||!imageMatches(data,ph.mime))throw Error('Invalid image');
  const result=await google(chat,'generateContent',{contents:[{role:'user',parts:[{text:visionPrompt},{inlineData:{mimeType:ph.mime,data:data.toString('base64')}}]}],generationConfig:{maxOutputTokens:420,responseMimeType:"application/json",temperature:0}},ph.ticket);
  const {unsafe,description}=readObservation(result.candidates?.[0]?.content?.parts);
  if(unsafe){
   await pool.query('select smart_desk.guard_photo_input($1,$2)',[ph.ticket,d.path+' '+description]);
   throw Error('Photo requires human review');
  }
  await pool.query("update smart_desk.cloud_photos set analysis_state='analyzed',description=$2 where path=$1",[d.path,description]);return send(200,{description})
 }catch(e){console.error('Photo analysis',e.name);await pool.query("update smart_desk.cloud_photos set analysis_state='manual' where path=$1",[d.path]);return send(200,{description:''})}
}
export async function lookupCloudPhoto(ticket){
 const {rows:[r]}=await pool.query('select path,description,analysis_state from smart_desk.cloud_photos where ticket=$1',[ticket]);if(!r)return {};
 if(r.description&&injection(r.description)){
  await pool.query('select smart_desk.guard_photo_input($1,$2)',[ticket,r.path+' '+r.description]);
  return {photoNeedsReview:true};
 }
 if(r.analysis_state==='analyzed')return {photoDescription:r.description};
 const out=await fetch('http://127.0.0.1:5678/webhook/ssd-photo-describe',{method:'POST',headers:{'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},body:JSON.stringify({path:r.path}),signal:AbortSignal.timeout(65000)});
 const d=await out.json();return {photoDescription:d.description||'',photoNeedsReview:!d.description};
}

export function imageMatches(buf,mime){
 if(buf.length<16)return false;
 if(mime==='image/png')return buf.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&buf.toString('ascii',12,16)==='IHDR'&&buf.subarray(-8,-4).toString()==='IEND';
 if(mime==='image/jpeg')return buf[0]===255&&buf[1]===216&&buf[2]===255&&buf[buf.length-2]===255&&buf[buf.length-1]===217;
 return mime==='image/webp'&&buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP'&&buf.readUInt32LE(4)+8===buf.length&&['VP8 ','VP8L','VP8X'].includes(buf.toString('ascii',12,16));
}
