export const trialQuestions = Object.freeze([
  "Каква е таксата за диагностика след изтичане на гаранцията?",
  "Wie lange dauert die Lieferung innerhalb der EU?",
  "Как да свържа HT Plug Mini с приложението?"
]);

export function coherePayload(question, sources) {
  if (!trialQuestions.includes(question)) return null;
  if (!Array.isArray(sources) || !sources.length || sources.length > 10) throw Error('Invalid handbook candidates');
  const documents = sources.map(({section, content}) => {
    if (typeof section !== 'string' || typeof content !== 'string' || !content.trim()) throw Error('Invalid handbook entry');
    return section + '\n' + content;
  });
  return {model: 'rerank-v3.5', query: question, documents, top_n: documents.length};
}

export function rankedSources(sources, results) {
  if (!Array.isArray(results) || results.length !== sources.length) throw Error('Incomplete Cohere result');
  const indices = new Set();
  return results.map(({index, relevance_score: score}) => {
    if (!Number.isInteger(index) || index < 0 || index >= sources.length || indices.has(index) ||
        !Number.isFinite(score) || score < 0 || score > 1) throw Error('Invalid Cohere result');
    indices.add(index);
    return sources[index];
  });
}

export async function rerankForTrial(db, ctx, sources, endpoint) {
  const payload = coherePayload(ctx.message, sources);
  if (!payload || process.env.SSD_COHERE_TRIAL !== 'enabled') return sources;
  db.exec('create table if not exists cohere_trial(question text primary key, ranking text)');
  const saved = db.prepare('select ranking from cohere_trial where question=?').get(ctx.message);
  const ids = sources.map(source => source.id);
  if (saved) {
    if (!saved.ranking) return sources;
    const cached = JSON.parse(saved.ranking);
    if (cached.length !== ids.length || !ids.every(id => cached.includes(id))) return sources;
    return cached.map(id => sources.find(source => source.id === id));
  }
  const reservation = db.prepare('insert or ignore into cohere_trial(question) select ? where (select count(*) from cohere_trial) < 3').run(ctx.message);
  if (!reservation.changes) return sources;
  const response = await fetch(endpoint, {
    method: 'POST', headers: {'content-type':'application/json','x-desk-webhook':process.env.DESK_WEBHOOK_SECRET},
    body: JSON.stringify(payload), signal: AbortSignal.timeout(20000), redirect: 'error'
  });
  if (!response.ok) throw Error('Cohere relay HTTP ' + response.status);
  const ranked = rankedSources(sources, (await response.json()).results);
  db.prepare('update cohere_trial set ranking=? where question=?').run(JSON.stringify(ranked.map(doc => doc.id)),ctx.message);
  return ranked;
}
