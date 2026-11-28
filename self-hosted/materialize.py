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
for n in ('form.html','form.js','app.css','desk.css','policy.mjs','language.mjs','package.json','package-lock.json','handbook.json'):
    shutil.copyfile(base/n,out/n)
for n in ('app.mjs','database.mjs','auth.mjs','login.js','Dockerfile','compose.yaml','init.sql'):
    shutil.copyfile(here/n,out/n)
subprocess.run([sys.executable,str(here/'migrate.py'),str(base),str(out/'migrate.sql')],check=True)
staff=get('staff.html')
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
meter=meter[:start]+"""function allowance(){const n=Number(process.env.SSD_GEMINI_LIMIT||0);return {limit:Number.isInteger(n)?Math.max(0,Math.min(n,20)):0,usage:'select count(*) from calls'}}
"""+meter[end:]
put('meter.mjs',meter)
work=get('work.mjs').replace("return send(200,{...ctx,detectedLanguage:", "const history=(await pool.query('select message from smart_desk.agent_memory where session_id=$1 order by id desc limit 4',[d.ticket])).rows.map(x=>x.message);\n return send(200,{...ctx,history,detectedLanguage:")
put('work.mjs',work)
(out/'n8n').mkdir(exist_ok=True)
for kind in ('main','index','provider','error'):
    p=base/'n8n'/f'{kind}.json'
    if not p.exists(): p=base/f'{kind}-workflow.json'
    wf=json.loads(p.read_text(encoding='utf-8-sig').replace('http://127.0.0.1:3264','http://app:3264'))
    wf['settings'].pop('errorWorkflow',None)
    for n in wf['nodes']:
        for typ,c in n.get('credentials',{}).items():
            c.pop('id',None)
            if typ=='smtp': c['name']='Test SMTP'
            if typ=='googlePalmApi' and n['name']=='Google Gemini': c['name']='Gemini Provider'
        if n['type'].endswith('.emailSend'):
            for key in ('toEmail','fromEmail'): n['parameters'][key]='review@example.invalid'
        if n['name']=='Агент':
            n['parameters']['text']=n['parameters']['text'].replace('age_days:', 'history:$("Контекст").first().json.history,age_days:')
    (out/'n8n'/f'{kind}.json').write_text(json.dumps(wf,ensure_ascii=False),encoding='utf-8')
