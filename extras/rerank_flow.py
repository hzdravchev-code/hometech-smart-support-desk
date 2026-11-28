"""Add a metered Cohere ranking step between pgvector retrieval and the support agent."""
import uuid

SOURCE = 'Кандидати от наръчника'
FINAL = 'Намери източници'
CLAIM = 'Резервирай Rerank'
GATE = 'Разрешена заявка'
RANK = 'Cohere Rerank'
CHECK = 'Свери индексите'
RECEIPT = 'Запиши подредбата'


def add_ranking(w, table_id, credential_id):
    nodes = {n['name']: n for n in w['nodes']}
    links = w['connections']
    assert SOURCE not in nodes and FINAL in nodes and 'Агент' in nodes
    original = nodes[FINAL]
    assert links[FINAL]['main'][0][0]['node'] == 'Агент'
    original['name'] = SOURCE
    for branches in links.values():
        for outputs in branches.values():
            for output in outputs:
                for edge in output:
                    if edge['node'] == FINAL:
                        edge['node'] = SOURCE
    downstream = links.pop(FINAL)
    source_x, source_y = original['position']
    for n in w['nodes']:
        if n['position'][0] > source_x:
            n['position'][0] += 1660
    zone = nodes['4 · Отговор по наръчника']['parameters']
    zone['width'] += 1660
    zone['content'] += '\nCohere подрежда извлечените откъси за разрешените тестове. PostgreSQL резервира всяка заявка еднократно.'

    def node(name, kind, version, dx, params, note, **extras):
        uid = str(uuid.uuid5(uuid.NAMESPACE_URL, 'ssd.exam.rerank/'+name))
        w['nodes'].append(dict(id=uid, name=name, type='n8n-nodes-base.'+kind,
                               typeVersion=version, position=[source_x+dx,source_y],
                               parameters=params, notes=note, notesInFlow=True, **extras))

    def connect(start, end, port=0):
        outputs = links.setdefault(start, {'main':[]})['main']
        while len(outputs) <= port:
            outputs.append([])
        outputs[port].append(dict(node=end,type='main',index=0))

    def table(filters, values):
        return {'resource':'row','operation':'update','dataTableId':{'__rl':True,'mode':'id','value':table_id},
                'matchType':'allConditions','filters':{'conditions':[{'keyName':k,'condition':'eq','keyValue':v} for k,v in filters]},
                'columns':{'mappingMode':'defineBelow','value':values},'options':{}}

    ticket = '={{ $("Контекст").first().json.ticket }}'
    question = '={{ $("Контекст").first().json.message }}'
    node(CLAIM,'dataTable',1.1,210,table([('question',question),('state','open')],
         {'state':'claimed','ticket':ticket,'run':'={{ String($execution.id) }}'}),
         'Резервира един разрешен ред за точно този въпрос.',alwaysOutputData=True)
    node(GATE,'if',2.2,445,{'conditions':{'options':{'caseSensitive':True,'typeValidation':'strict','version':2},
        'conditions':[{'leftValue':'={{ $json.state || "" }}','rightValue':'claimed',
        'operator':{'type':'string','operation':'equals'}}],'combinator':'and'},'options':{}},
        'При изчерпан лимит агентът използва подредбата от pgvector.')
    node(RANK,'httpRequest',4.3,665,{'method':'POST','url':'https://api.cohere.com/v2/rerank',
        'authentication':'predefinedCredentialType','nodeCredentialType':'cohereApi','sendBody':True,
        'specifyBody':'json','jsonBody':'={{ {model:"rerank-v3.5",query:$json.question,documents:$("Кандидати от наръчника").first().json.sources.map(s=>s.section+"\\n"+s.content),top_n:$("Кандидати от наръчника").first().json.sources.length} }}',
        'options':{'timeout':18000,'redirect':{'redirect':{'followRedirects':False}}}},
        'Изпраща разрешения синтетичен въпрос и откъсите. Запазва всички кандидати.',
        credentials={'cohereApi':{'id':credential_id,'name':'Cohere account'}},retryOnFail=False,onError='continueErrorOutput')
    node(CHECK,'code',2,890,{'jsCode':"""const docs=$('Кандидати от наръчника').first().json.sources;
const results=$json.results;
const valid=Array.isArray(results) && results.length===docs.length && results.every(r=>Number.isInteger(r.index) && r.index>=0 && r.index<docs.length && Number.isFinite(r.relevance_score)) && new Set(results.map(r=>r.index)).size===docs.length;
return [{json:{state:valid?'ranked':'fallback',ids:valid?results.map(r=>docs[r.index].id).join(','):''}}];"""},
         'Приема само пълна подредба без липсващи или повторени индекси.')
    node(RECEIPT,'dataTable',1.1,1120,table([('ticket',ticket),('state','claimed')],
         {'state':'={{ $json.state }}','ranked_ids':'={{ $json.ids }}'}),
         'Записва изпълнението и подредбата за проверка в таблото на n8n.')
    node(FINAL,'code',2,1360,{'jsCode':"""const docs=$('Кандидати от наръчника').first().json.sources;
if ($json.state!=='ranked') return [{json:{sources:docs}}];
const byId=new Map(docs.map(d=>[String(d.id),d]));
return [{json:{sources:$json.ranked_ids.split(',').map(id=>byId.get(id))}}];"""},
         'Подава същите проверени източници на агента, инструмента и правилата R1–R8.')
    connect(SOURCE,CLAIM)
    if len(downstream['main'])>1:
        links[SOURCE]['main'].append(downstream['main'][1])
    connect(CLAIM,GATE)
    connect(GATE,RANK)
    connect(GATE,FINAL,1)
    connect(RANK,CHECK)
    connect(RANK,CHECK,1)
    connect(CHECK,RECEIPT)
    connect(RECEIPT,FINAL)
    connect(FINAL,'Агент')
    return w
