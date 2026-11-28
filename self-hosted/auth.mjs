import {createHash,randomBytes} from 'node:crypto';
import {pool,transaction} from './database.mjs';
const hash=value=>createHash('sha256').update(value).digest();
function token(req){return /(?:^|;\s*)__Host-ssd=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1]}
export async function identity(req){
 const key=token(req);if(!key)return null;
 const r=await pool.query('select s.user_id from smart_desk.staff_sessions t join smart_desk.staff s on s.user_id=t.staff_id where t.token_digest=$1 and t.expires_at>now() and s.enabled',[hash(key)]);
 return r.rows[0]?.user_id;
}
export async function login(data,res){
 if(typeof data?.email!=='string'||typeof data.password!=='string'||data.email.length>254||data.password.length>128)return false;
 const user=await pool.query("select user_id from smart_desk.staff where enabled and lower(email)=lower($1) and password_hash=extensions.crypt($2,password_hash)",[data.email.trim(),data.password]);
 if(!user.rowCount)return false;
 const key=randomBytes(32).toString('hex');
 await transaction(async db=>{await db.query('delete from smart_desk.staff_sessions where expires_at<now()');await db.query("insert into smart_desk.staff_sessions values ($1,$2,now()+interval '4 hours')",[hash(key),user.rows[0].user_id])});
 res.setHeader('Set-Cookie','__Host-ssd='+key+'; Max-Age=14400; Path=/; Secure; HttpOnly; SameSite=Strict');
 return true;
}
export async function logout(req,res){
 const key=token(req);if(key)await pool.query('delete from smart_desk.staff_sessions where token_digest=$1',[hash(key)]);
 res.setHeader('Set-Cookie','__Host-ssd=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict');
}
