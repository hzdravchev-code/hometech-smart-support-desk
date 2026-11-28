import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

export function errorJournal(file,save){
 const db=new DatabaseSync(file);
 db.exec('create table if not exists pending_errors(id text primary key,payload text not null)');
 let busy=false;
 async function flush(){
  if(busy)return;
  busy=true;
  try{
   for(const row of db.prepare('select id,payload from pending_errors order by rowid limit 32').all()){
    await save(row.id,JSON.parse(row.payload));
    db.prepare('delete from pending_errors where id=?').run(row.id);
   }
  }finally{busy=false}
 }
 function enqueue(ticket,source){
  const match=String(source.execution||'').match(/(?:^|\/)([a-z\d-]{1,80})\/?$/i);
  const data={ticket:ticket||null,workflow:String(source.workflow||'n8n').slice(0,128),node:String(source.node||'workflow').slice(0,128),execution:match?.[1]||'',message:'Неуспешна операция. Прегледайте изпълнението в n8n.'};
  const key=createHash('sha256').update(JSON.stringify(data)).digest('hex');
  db.prepare('insert or ignore into pending_errors values(?,?)').run(key,JSON.stringify(data));
  return key;
 }
 return {enqueue,flush,close:()=>db.close()};
}
