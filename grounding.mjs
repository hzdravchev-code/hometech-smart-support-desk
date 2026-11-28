export function ground(c,decision,sources){
 const modelLang=decision.language.toLowerCase().split('-')[0];
 const lang=c.detectedLanguage||modelLang;
 decision.language=lang;
 const de=lang==='de', bg=lang==='bg';
 const cite=id=>{if(!sources.some(s=>s.id===id))throw Error('Missing policy source '+id);decision.sources=[id]};
 const opening=de?'Hallo '+c.buyer+',':'Здравейте, '+c.buyer+',';
 const closing=de?'Ihr HomeTech-Supportteam':'Екипът по поддръжка на HomeTech';
 const reply=text=>{decision.reply=opening+'\n\n'+text+'\n\n'+closing};
 if((bg||de)&&decision.refund&&['R3','R6'].includes(decision.rule)&&c.age>=0&&c.age<=30){
 cite(3);reply(de?'Ein Mitarbeiter prüft Ihren Rückgabeantrag. Bitte antworten Sie mit Ihrer Bestellnummer. Nach der Freigabe senden wir Ihnen ein vorfrankiertes Rücksendeetikett.':'Служител ще прегледа искането ви за връщане. Отговорете с номера на поръчката. При одобрение ще получите предплатен етикет за връщане.');
 }
 if(de&&decision.department==='Shipping & delivery'&&[ 'R6','R7' ].includes(decision.rule)&&sources.some(s=>s.id===2)){
 cite(2);reply('Wir versenden Bestellungen innerhalb eines Werktags. Die Lieferung dauert in Bulgarien 1–2 Werktage, in andere EU-Länder 3–6 Werktage. Beim Versand erhalten Sie die Sendungsnummer per E-Mail. Hat sich die Sendung seit fünf Werktagen nicht bewegt, antworten Sie bitte mit Ihrer Bestellnummer. Wir veranlassen dann eine Prüfung beim Versanddienstleister, die bis zu sieben Werktage dauert.');
 }
 if((bg||de)&&decision.rule==='R2'){cite(3);reply(de?'Die Rückgabe ist genehmigt, sofern der Artikel vollständig und unbeschädigt ist. Antworten Sie mit Ihrer Bestellnummer auf diese E-Mail. Wir senden Ihnen ein vorfrankiertes Rücksendeetikett. Die Erstattung erfolgt 5–7 Werktage nach Eingang im Lager über die ursprüngliche Zahlungsart.':'Можете да върнете продукта, ако е комплектен и неповреден. Отговорете на този имейл с номера на поръчката и ще ви изпратим предплатен етикет. Ще възстановим сумата по първоначалния начин на плащане до 5–7 работни дни след получаване в склада.')}
 if((bg||de)&&decision.rule==='R4'){cite(4);reply(de?'Unser Serviceteam prüft den Garantiefall innerhalb von 10 Werktagen. Bei einem gedeckten Herstellungsfehler wird das Gerät repariert oder ersetzt. Ein Mitarbeiter prüft Ihre Anfrage.':'Сервизният ни екип ще провери гаранционния случай до 10 работни дни. При покрит производствен дефект устройството се ремонтира или заменя. Служител ще прегледа запитването ви.')}
 if((bg||de)&&decision.rule==='R5'){cite(4);reply(de?'Die Garantie von 24 Monaten ist abgelaufen. Wir bieten eine kostenpflichtige Reparatur an. Die Diagnose kostet 15 €. Wenn Sie die Reparatur annehmen, wird dieser Betrag angerechnet.':'24-месечната гаранция е изтекла. Можем да предложим платен ремонт. Диагностиката струва 15 евро и сумата се приспада от цената на ремонта, ако го приемете.')}
 if((bg||de)&&decision.rule==='R8'){decision.sources=[];reply(de?'Ich leite Ihre Anfrage zur Prüfung an einen Kollegen weiter.':'Ще предам запитването ви на колега за преглед.')}
 if((bg||de)&&decision.rule==='R6'&&decision.department==='Technical support'){decision.sources=[];reply(de?'Ein Mitarbeiter prüft Ihr Anliegen mit hoher Priorität.':'Предаваме запитването ви за приоритетен преглед от служител.')}
 if(decision.rule==='R7'&&!decision.sources.length)throw Error('Unverified automatic answer');
 if(c.detectedLanguage&&modelLang!==lang&&!(de&&decision.department==='Shipping & delivery')&&!['R2','R4','R5','R8'].includes(decision.rule)){
 decision.status='Manual review';decision.reason='Езикът на черновата изисква проверка от служител.';
 }
 return decision;
}
