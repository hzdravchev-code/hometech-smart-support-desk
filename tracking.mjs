import {createHmac} from 'node:crypto';
export async function trackTicket(pool,data,peer,secret,send){
  if(typeof data?.ticket!=='string'||typeof data?.email!=='string')return send(400,{});
  const ticket=data.ticket.trim(),email=data.email.trim();
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ticket)||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return send(400,{});
  const address=createHmac('sha256',secret).update(String(peer)).digest('hex');
  const {rows}=await pool.query('select smart_desk.track_ticket($1,$2,$3) result',[ticket,email,address]);
  const {code,status,reply}=rows[0].result;
  return send(code,code===200?{status,reply}:{});
}
