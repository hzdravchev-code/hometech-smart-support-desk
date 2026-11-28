"""Assemble a self-hosted build from the same checked-in form, dashboard and workflow logic."""
from pathlib import Path
import json
import shutil
import sys
import subprocess
import re

here=Path(__file__).resolve().parent
base,out=(Path(x).resolve() for x in sys.argv[1:3])
out.mkdir(parents=True, exist_ok=True)
def get(n): return (base/n).read_text(encoding='utf-8-sig')
def put(n,s): (out/n).write_text(s,encoding='utf-8',newline='\n')
def cut(s,a,b):
    assert a in s and b in s, (a,b)
    return s[s.index(a):s.index(b,s.index(a))]
for n in ('track.html','track.js','tracking.mjs','form.html','form.js','app.css','desk.css','policy.mjs','guard-inputs.mjs','error-journal.mjs','native-index.mjs','language.mjs','package.json','package-lock.json','handbook.json'):
    shutil.copyfile(base/n,out/n)
for n in ('app.mjs','database.mjs','auth.mjs','login.js','staff-reply.mjs','staff-editor.js','photos.mjs','manager.mjs','manager.html','manager.js','Dockerfile','compose.yaml','init.sql'):
    shutil.copyfile(here/n,out/n)
subprocess.run([sys.executable,str(here/'migrate.py'),str(base),str(out/'migrate.sql')],check=True)
put('form.html',get('form.html').replace('<button disabled>', '<label>Снимка (по желание)<input type="file" name="photo" accept=".jpg,.jpeg,.png,.webp"></label><small>JPG, PNG или WEBP до 5 MB.</small><button disabled>'))
shutil.copyfile(here/'photo-form.js',out/'form.js')
staff=get('staff.html').replace('</header>','<a href="/manager">Мениджърски чат</a></header>')
login=cut(staff,'<section id="login">','<p id="status"')
put('login.html', cut(staff,'<!doctype html>','<main class="staff">')+'<main class="staff">'+login+'<p id="status" role="status"></p></main><script type="module" src="/login.js"></script></html>')
put('staff.html', staff.replace(login,'').replace('<script src="/supabase.js"></script>',''))
js=get('staff.js')
api="""async function api(path,method='GET'){return fetch(path,{method})}
"""
js=js[js.index('const $='):].replace(cut(js,'const config=','let offset='),'')
js=js.replace(cut(js,'async function api(','function overview('),api)
js=js[:js.index('async function show()')]
js=js.replace("$('login').hidden=false;","").replace("$('login').hidden=true;","")
js=js.replace("if(!r.ok){","if(r.status===401){location.replace('/login');return}if(!r.ok){")
js="import {appendReplyEditor} from './staff-editor.js';\n"+js.replace(" box.append(dl);"," box.append(dl);\n appendReplyEditor(box,t,load);")
js=js.replace(' box.append(dl);', ''' box.append(dl);
 if(t.photo){
  const photo=document.createElement('img');photo.alt='Снимка към запитването';photo.width=220;photo.loading='lazy';photo.src=t.photo.url;box.append(photo);
  box.append(el('p',t.photo.description||'Снимката очаква преглед.'));
 }''')
put('staff.js',js+"""
const updates=new EventSource('/api/events');
updates.addEventListener('update',()=>{connected=true;load()});
updates.onerror=()=>{connected=false;$('status').textContent='Връзката се възстановява…'};
$('prev').onclick=()=>{offset=Math.max(0,offset-25);load()};
$('next').onclick=()=>{offset+=25;load()};
$('logout').onclick=async()=>{await api('/api/logout','POST');updates.close();location.replace('/login')};
load();
""")
dashboard=get('dashboard.mjs')
query=cut(dashboard,'  const values=','  await db.query(\'commit\');send(200,{rows,total,stats});').replace('db.query','pool.query')
put('inbox.mjs',"import {pool} from './database.mjs';\nexport async function inbox(filters){\n"+query+"  return {rows,total,stats};\n}\n")
meter=get('meter.mjs')
meter=meter.replace("http://127.0.0.1:5678/webhook/ssd-exam-provider","http://n8n:5678/webhook/ssd-exam-provider")
start=meter.index("db.exec('create table if not exists exam_retest")
end=meter.index('export function remaining',start)
meter=meter[:start]+"""function allowance(){const n=Number(process.env.SSD_GEMINI_LIMIT||0);return {limit:Number.isInteger(n)?Math.max(0,Math.min(n,50)):0,usage:'select count(*) from calls'}}
"""+meter[end:]
start=meter.index('function relayBudget()');end=meter.index('export async function modelRoute',start)
meter=meter[:start]+"function relayBudget(){return 'self-hosted-n8n-relay'}\n"+meter[end:]
put('meter.mjs',meter)
work=get('work.mjs').replace("return send(200,{...ctx,detectedLanguage:", "const history=(await pool.query('select message from smart_desk.agent_memory where session_id=$1 order by id desc limit 4',[d.ticket])).rows.map(x=>x.message);\n return send(200,{...ctx,history,detectedLanguage:")
work="import {photoContext} from './photos.mjs';\n"+work.replace('return send(200,{...ctx,history,','const photo=await photoContext(d.ticket);\n if(photo.photoNeedsReview){await pool.query("select smart_desk.defer_ticket($1,$2,$3)",[d.ticket,"Снимката изисква преглед от служител.",String(d.execution||"")]);return send(200,{process:false,ticket:d.ticket})}\n return send(200,{...ctx,...photo,history,')
put('work.mjs',work)
(out/'n8n').mkdir(exist_ok=True)
for p in (here/'workflows').glob('*.json'):
    shutil.copyfile(p,out/'n8n'/p.name)
