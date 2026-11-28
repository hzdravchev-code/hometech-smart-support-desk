import {randomUUID,createHmac} from 'node:crypto';
const kinds={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
export async function cloudReserve(pool,req,send,base,key,secret){
 const d=req.body;if(!d||typeof d.email!=='string'||d.email.length>254||typeof d.order_ref!=='string'||!Object.hasOwn(kinds,d.mime)||!Number.isInteger(d.bytes)||d.bytes<1||d.bytes>5242880)return send(400,{});
 const path=randomUUID()+'.'+kinds[d.mime],peer=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0];
 const hash=createHmac('sha256',secret).update(peer).digest('hex');
 const {rows}=await pool.query('select smart_desk.reserve_cloud_photo($1,$2,$3,$4,$5,$6) code',[path,d.order_ref,d.email,d.mime,d.bytes,hash]);
 const code=rows[0].code;return send(code,code===201?{path,method:'POST',upload:base+'/storage/v1/object/ssd-exam-photos/'+path,headers:{apikey:key}}:{});
}
