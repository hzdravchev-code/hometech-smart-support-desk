const el=id=>document.getElementById(id);
let client,storageKey,session;
async function api(path,options={}){
 const headers={'content-type':'application/json'};
 if(client){const {data}=await client.auth.getSession();if(data.session)headers.authorization='Bearer '+data.session.access_token}
 return fetch(path,{...options,headers,cache:'no-store'});
}
function message(title,body){
 const line=document.createElement('p'),label=document.createElement('strong');
 label.textContent=title+' ';line.append(label,document.createTextNode(body));el('messages').append(line);
}
function newSession(){session=crypto.randomUUID();sessionStorage.setItem(storageKey,session);el('messages').replaceChildren()}
async function start(){
 if(window.supabase){const cfg=await (await fetch('/config')).json();client=window.supabase.createClient(cfg.url,cfg.key)}
 const response=await api('/api/manager');if(!response.ok){el('notice').textContent=response.status===401?'Влезте през служебното табло.':'Този профил няма управленски достъп.';return}
 storageKey='ssd.manager.'+(await response.json()).actor;session=sessionStorage.getItem(storageKey);if(!session)newSession();
 el('fresh').disabled=false;el('submit').disabled=false;
}
el('fresh').onclick=()=>{newSession();el('notice').textContent='Започнат е нов разговор.'};
el('ask').onsubmit=async event=>{
 event.preventDefault();const question=el('question').value.trim();if(!question||el('submit').disabled)return;
 el('submit').disabled=true;el('fresh').disabled=true;el('notice').textContent='Подготвя се отговор…';
 const request=crypto.randomUUID();message('Въпрос',question);el('question').value='';
 try{
  const response=await api('/api/manager',{method:'POST',body:JSON.stringify({request,session,question})});
  if(!response.ok)throw Error('Заявката не беше приета.');
  let result=await response.json();
  if(response.status===202){const deadline=Date.now()+95000;while(Date.now()<deadline){
   await new Promise(done=>setTimeout(done,1200));const poll=await api('/api/manager/jobs/'+request);
   if(!poll.ok)throw Error('Справката е недостъпна.');result=await poll.json();if(['done','error'].includes(result.state))break;
  }}
  if(typeof result.answer!=='string'||!result.answer.trim())throw Error('Отговорът е недостъпен. Проверете бюджета или опитайте по-късно.');
  message('Асистент',result.answer);el('notice').textContent='';
 }catch(error){el('notice').textContent=error.message}finally{el('submit').disabled=false;el('fresh').disabled=false}
};
start().catch(()=>{el('notice').textContent='Служебната връзка е недостъпна.'});
