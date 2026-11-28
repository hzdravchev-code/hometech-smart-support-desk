const form=document.querySelector('form'),result=document.querySelector('#result'),reply=document.querySelector('#reply');
const states={'New':'Получено','Auto-answered':'Обработено','Waiting for approval':'Очаква одобрение','Manual review':'При служител','Approved':'Одобрено','Approved & sent':'Одобрено и изпратено','Rejected':'Отказано','Closed':'Затворено'};
form.onsubmit=async event=>{
  event.preventDefault();const button=form.querySelector('button');button.disabled=true;reply.textContent='';
  try{
    const r=await fetch('/api/track',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))});
    if(r.ok){const data=await r.json();result.textContent='Статус: '+(states[data.status]||'В обработка');reply.textContent=data.reply||'';}
    else result.textContent=r.status===429?'Много проверки. Опитайте след минута.':r.status===404||r.status===400?'Не е намерено запитване с тази комбинация.':'Временно не може да се направи справка.';
  }catch{result.textContent='Няма връзка с поддръжката.';}finally{button.disabled=false;}
};
form.querySelector('button').disabled=false;
