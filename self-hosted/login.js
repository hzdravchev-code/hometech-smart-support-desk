const f=document.querySelector('form'),status=document.getElementById('status');
f.onsubmit=async event=>{event.preventDefault();const submit=f.querySelector('button');submit.disabled=true;
 try{const r=await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(f)))});f.password.value='';if(r.ok)location.replace('/staff');else status.textContent=r.status===429?'Опитайте отново след минута.':'Неуспешен вход.'}
 catch{status.textContent='Няма връзка със сървъра.'}finally{submit.disabled=false}};
f.querySelector('button').disabled=false;
