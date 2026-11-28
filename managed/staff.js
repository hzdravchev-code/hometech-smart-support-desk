const $=id=>document.getElementById(id);
const config=await (await fetch('/config')).json();
const client=supabase.createClient(config.url,config.key);
let offset=0,version=0,channel,opened=new Set(),connected=false;
const statuses=['New','Auto-answered','Waiting for approval','Approved','Approved & sent','Rejected','Manual review','Closed'];
const departments=['Technical support','Returns & refunds','Shipping & delivery','Billing & invoices','Other'];
for(const [id,items] of [['s',statuses],['d',departments],['u',['High','Medium','Low']]]){
 for(const value of ['',...items])$(id).add(new Option(value||'Всички',value));
 $(id).onchange=()=>{offset=0;load()};
}
function el(tag,text){const e=document.createElement(tag);e.textContent=text;return e}
async function api(path,method='GET'){
 const session=(await client.auth.getSession()).data.session;
 return fetch(path,{method,headers:{authorization:'Bearer '+(session?.access_token||'')}});
}
function overview(stats,key,id){
 const counts=new Map();
 for(const row of stats)counts.set(row[key],(counts.get(row[key])||0)+row.n);
 $(id).replaceChildren(...Array.from(counts,([k,v])=>el('p',k+' · '+v)));
 if(!counts.size)$(id).textContent='0';
}
function card(t){
 const box=document.createElement('details');box.open=opened.has(t.id);box.className=t.urgency==='High'?'urgent':'';
 box.ontoggle=()=>box.open?opened.add(t.id):opened.delete(t.id);
 const title=document.createElement('summary');
 title.append(el('strong',t.customer_name+' · '+t.order_number),el('span',[t.status,t.urgency,t.department].filter(Boolean).join(' · ')),el('small',t.message));box.append(title);
 const dl=document.createElement('dl');
 for(const [key,value] of [['Запитване №',t.id],['Получено',new Date(t.created_at).toLocaleString('bg-BG')],['Съобщение',t.message],['AI резюме',t.summary],['Настроение',t.sentiment],['Сила / увереност',[t.sentiment_score,t.confidence].filter(x=>x!=null).join(' / ')],['Решение',[t.rule,t.status_reason].filter(Boolean).join(' · ')],['Сума за връщане',t.refund_amount==null?null:t.refund_amount+' EUR'],['Чернова',t.draft_reply],['Финален отговор',t.final_reply],['Коментар',t.review_comment],['Обработено от',t.processed_by_contact],['Писмо',t.mail_state]])if(value!=null&&value!=='')dl.append(el('dt',key),el('dd',value));
 box.append(dl);
 if(t.photo){const img=document.createElement('img');img.alt='Снимка към запитването';img.width=220;img.loading='lazy';box.append(img,el('p',t.photo.description||'Снимката очаква преглед.'));
  const showPhoto=async()=>{if(!box.open||img.dataset.loading)return;img.dataset.loading='yes';try{const r=await client.storage.from('ssd-exam-photos').createSignedUrl(t.photo.path,120);if(r.error)throw r.error;img.src=r.data.signedUrl}catch{img.alt='Снимката временно е недостъпна.'}finally{delete img.dataset.loading}};
  box.addEventListener('toggle',showPhoto);if(box.open)showPhoto();
 }
 if(['Manual review','Auto-answered','Approved & sent','Rejected'].includes(t.status)&&t.mail_state!=='sending'){
  const b=el('button','Затвори запитването');b.onclick=async()=>{b.disabled=true;try{const r=await api('/api/close/'+t.id,'POST');if(!r.ok)throw Error();await load()}catch{$('status').textContent='Промяната не беше записана. Обновете таблото.';b.disabled=false}};box.append(b)
 }
 return box;
}
async function load(){
 const seq=++version;
 try{
  const q=new URLSearchParams({status:$('s').value,department:$('d').value,urgency:$('u').value,offset:String(offset)});
  const r=await api('/api/inbox?'+q);if(seq!==version)return;
  if(!r.ok){$('desk').hidden=true;$('login').hidden=false;$('list').replaceChildren();$('status').textContent=r.status===403?'Нямате служебен достъп.':'Входът или връзката трябва да се възстанови.';return}
  const {rows,total,stats}=await r.json();if(seq!==version)return;
  if(!rows.length&&offset>0){offset=0;return load()}
  $('desk').hidden=false;$('login').hidden=true;
  $('openCount').textContent=stats.reduce((a,s)=>a+s.n,0);overview(stats,'department','byDepartment');overview(stats,'urgency','byUrgency');
  $('list').replaceChildren(...rows.map(card));$('count').textContent=total?(offset+1)+'–'+(offset+rows.length)+' от '+total:'Няма запитвания за избраните филтри.';
  $('prev').disabled=offset===0;$('next').disabled=offset+rows.length>=total;
  $('status').textContent=connected?'Свързано на живо':'Свързване към обновяванията на живо…';
 }catch{if(seq===version)$('status').textContent='Грешка при зареждане на таблото.'}
}
async function show(){
 if(channel)await client.removeChannel(channel);await load();if($('desk').hidden)return;
 channel=client.channel('desk-inbox').on('postgres_changes',{event:'*',schema:'public',table:'ssd_tickets'},load).subscribe(s=>{connected=s==='SUBSCRIBED';if(connected)load();else $('status').textContent='Връзката на живо се възстановява…'});
}
$('login').querySelector('form').onsubmit=async e=>{e.preventDefault();const f=e.target;const {error}=await client.auth.signInWithPassword(Object.fromEntries(new FormData(f)));f.password.value='';if(error){$('status').textContent='Неуспешен вход.';return}await show()};
$('prev').onclick=()=>{offset=Math.max(0,offset-25);load()};$('next').onclick=()=>{offset+=25;load()};
$('logout').onclick=async()=>{await client.removeAllChannels();await client.auth.signOut();location.replace('/staff')};
$('login').querySelector('button').disabled=false;
if((await client.auth.getSession()).data.session)await show();
