import {readFileSync} from 'node:fs';

const docs=JSON.parse(readFileSync(new URL('./handbook.json',import.meta.url),'utf8'));
const fullText=d=>d.section+'\n'+d.content;
export async function indexPlan(pool){
 await pool.query('select smart_desk.stage_handbook($1::jsonb)',[JSON.stringify(docs)]);
 return {docs:docs.map(d=>({id:d.id,text:fullText(d)}))};
}

export async function handbookEmbeddings(pool,input,generate){
 const requests=input?.requests;
 if(!Array.isArray(requests)||!requests.length||requests.length>100)throw Error('Invalid handbook batch');
 const selected=requests.map(r=>{
  const t=r?.content?.parts?.[0]?.text;
  const d=docs.find(x=>[fullText(x),fullText(x).replaceAll('\n',' ')].includes(t));
  if(!d)throw Error('Unknown handbook passage');
  return d;
 });
 const {rows}=await pool.query('select id,section,content,embedding::text as embedding from smart_desk.kb_documents where id=any($1::int[])',[selected.map(d=>d.id)]);
 const result=new Map();
 for(const row of rows)if(selected.some(d=>d.id===row.id&&d.section===row.section&&d.content===row.content))result.set(row.id,{values:JSON.parse(row.embedding)});
 const missing=[...new Map(selected.filter(d=>!result.has(d.id)).map(d=>[d.id,d])).values()];
 if(missing.length){
  const batch=await generate({requests:missing.map(d=>({model:'models/gemini-embedding-001',content:{parts:[{text:fullText(d)}]},taskType:'RETRIEVAL_DOCUMENT',outputDimensionality:768}))});
  if(batch.embeddings?.length!==missing.length)throw Error('Missing embeddings');
  missing.forEach((d,i)=>result.set(d.id,batch.embeddings[i]));
 }
 const embeddings=selected.map(d=>result.get(d.id));
 if(embeddings.some(e=>e?.values?.length!==768))throw Error('Unexpected embedding dimensions');
 return {embeddings};
}
