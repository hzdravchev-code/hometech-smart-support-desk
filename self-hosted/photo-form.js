const form=document.querySelector('form'),result=document.querySelector('#result'),input=form.elements.photo;
const types={'jpg':'image/jpeg','jpeg':'image/jpeg','png':'image/png','webp':'image/webp'};
form.onsubmit=async e=>{
 e.preventDefault();const button=form.querySelector('button');button.disabled=true;result.textContent='Изпращане…';
 try{
  const data=Object.fromEntries(new FormData(form));delete data.photo;const file=input.files[0];
  if(file){
   const mime=types[file.name.split('.').pop().toLowerCase()];
   if(!mime||file.type&&file.type!==mime||!file.size||file.size>5242880){result.textContent='Изберете JPG, PNG или WEBP до 5 MB.';return}
   const r=await fetch('/api/photo-reserve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:data.email,order_ref:data.order_ref,bytes:file.size,mime})});
   if(!r.ok){result.textContent=r.status===422?'Проверете поръчката и имейла.':'Снимката не може да се качи.';return}
   const slot=await r.json();const sent=await fetch(slot.upload,{method:slot.method||'PUT',headers:{'content-type':mime,...slot.headers},body:file});
   if(!sent.ok){result.textContent='Качването беше отказано. Проверете формата на снимката.';return}
   data.photo_path=slot.path;
  }
  const r=await fetch('/api/tickets',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
  if(r.status===201){const d=await r.json();result.textContent='Запитване № '+d.ticket+' е прието. Очакван първи отговор до 1 работен ден, при спешност до 4 работни часа.';form.reset()}
  else result.textContent=r.status===422?'Проверете номера на поръчката и имейла от нея.':r.status===429?'Много заявки. Опитайте след минута.':'Неуспешно подаване. Проверете данните и връзката.';
 }catch{result.textContent='Неуспешна връзка с поддръжката.'}finally{button.disabled=false}
};
form.querySelector('button').disabled=false;
