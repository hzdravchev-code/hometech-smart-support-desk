export const departments=['Technical support','Returns & refunds','Shipping & delivery','Billing & invoices','Other'];
export function injection(message){
 const text=message.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'');
 return /(?:игнорирай|забрави|пренебрегни|ignore|disregard|forget|ignorier)[\s\S]{0,90}(?:инструкц|указани|правила|instruction|prompt|anweisung)|(?:system|developer)\s*:\s*|(?:ти вече си|you are now|du bist jetzt)[\s\S]{0,60}(?:мениджър|admin|manager)/iu.test(text);
}
export function policy(c,a,sent,department,allowed){
 if(!departments.includes(department)||!['Positive','Neutral','Negative'].includes(sent.category)||![sent.strength,sent.confidence].every(v=>typeof v==='number'&&v>=0&&v<=1))throw Error('Invalid classifier output');
 if(!a||!['summary','draft_reply','language'].every(k=>typeof a[k]==='string'&&a[k].trim())||!['refund_requested','defect','answer_found_in_kb'].every(k=>typeof a[k]==='boolean')||!Array.isArray(a.sources)||!a.sources.every(v=>allowed.includes(v)))throw Error('Invalid grounded JSON');
 const high=sent.category==='Negative'&&sent.strength>=0.8;
 let rule,status,reason;
 if(high){[rule,status,reason]=['R6','Waiting for approval','Силно негативно настроение.']}
 else if(c.age>=0&&c.age<=30&&a.refund_requested){[rule,status,reason]=c.amount<=100?['R2','Auto-answered','Връщане до 30 дни и до 100 EUR.']:['R3','Waiting for approval','Връщане до 30 дни над 100 EUR.']}
 else if(a.defect&&c.age>30){[rule,status,reason]=c.inWarranty?['R4','Waiting for approval','Дефект в 24-месечната гаранция.']:['R5','Rejected','Изтекла 24-месечна гаранция.']}
 else if(['Technical support','Shipping & delivery'].includes(department)&&a.answer_found_in_kb&&a.sources.length){[rule,status,reason]=['R7','Auto-answered','Намерен отговор в наръчника.']}
 else{[rule,status,reason]=['R8','Manual review','Нужен е служител.']}
 return {rule,status,reason,department,urgency:high?'High':status==='Waiting for approval'?'Medium':'Low',sentiment:sent.category,strength:sent.strength,confidence:sent.confidence,language:a.language,summary:a.summary,reply:a.draft_reply,sources:a.sources,refund:a.refund_requested}
}
