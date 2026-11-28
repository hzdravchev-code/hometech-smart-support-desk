const form=document.querySelector('form'),result=document.querySelector('#result');
form.querySelector('button').disabled=false;
form.onsubmit=async e=>{
 e.preventDefault();const button=form.querySelector('button');button.disabled=true;result.textContent='Изпращане…';
 try{const r=await fetch('/api/tickets',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))});
 if(r.status===201){const data=await r.json();result.textContent='Запитване № '+data.ticket+' е прието. Очакван първи отговор до 1 работен ден, при спешност до 4 работни часа.';form.reset()}
 else if(r.status===422)result.textContent='Проверете номера на поръчката и имейла от нея.';
 else if(r.status===400)result.textContent='Проверете въведените данни.';
 else if(r.status===429)result.textContent='Моля, опитайте отново след минута.';
 else result.textContent='Услугата временно е недостъпна.';
 }catch{result.textContent='Неуспешна връзка с поддръжката.'}finally{button.disabled=false}
};
