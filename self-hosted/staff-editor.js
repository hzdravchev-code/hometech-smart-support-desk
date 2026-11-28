const edits=new Map();
export function appendReplyEditor(card,ticket,refresh){
  if(!['Waiting for approval','Manual review'].includes(ticket.status)||!ticket.draft_reply||!['','approval requested'].includes(ticket.mail_state||'')){
    edits.delete(ticket.id);return;
  }
  if(edits.has(ticket.id)){card.append(edits.get(ticket.id));return}
  const panel=document.createElement('section'), label=document.createElement('label'), field=document.createElement('textarea');
  const button=document.createElement('button'), info=document.createElement('p');
  label.textContent='Отговор към клиента';field.value=ticket.draft_reply;field.maxLength=3000;field.rows=5;
  label.append(field);button.type='button';button.textContent='Одобри и изпрати';info.setAttribute('role','status');
  const request=crypto.randomUUID();
  button.onclick=async()=>{
    if(!field.value.trim()){info.textContent='Попълнете отговора към клиента.';field.focus();return}
    field.readOnly=true;button.disabled=true;info.textContent='Изпращане…';
    try{
      const res=await fetch('/api/reply/'+ticket.id,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({request,reply:field.value})});
      if(res.status===200){info.textContent='Отговорът е изпратен.';edits.delete(ticket.id);await refresh();return}
      if(res.status===202){info.textContent='Изпращането вече е започнало.';await refresh();return}
      if(res.status===409){info.textContent='Запитването вече е обработено.';await refresh();return}
      if(res.status===401){location.replace('/login');return}
      if(res.status===400){field.readOnly=false;info.textContent='Проверете текста на отговора.'}
      else info.textContent='Липсва потвърждение. Проверете статуса преди повторен опит.';
    }catch{info.textContent='Връзката прекъсна. Проверете статуса на запитването.'}
    button.disabled=false;
  };
  panel.append(label,button,info);edits.set(ticket.id,panel);card.append(panel);
}
