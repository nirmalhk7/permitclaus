import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {POST} from './app/api/president/route.js'
test('untrusted cross-origin call cannot start a run',async()=>{
  assert.equal((await POST(new Request('http://localhost:3200',{method:'POST'}))).status,403)
})
test('all six droids grant only read-only web research',async()=>{
  for(const name of ['permit-claus','holly','noel','tinker','penny','frost']){
    const md=await readFile('.factory/droids/'+name+'.md','utf8')
    assert.deepEqual(JSON.parse(md.match(/^tools: (.+)$/m)[1]),['WebSearch','FetchUrl'])
  }
})

const source={url:'https://sfplanning.org/',date:'2026-12-13',evidence:'District map'}
const finding={text:'Review the district map.',sources:[source],assumptions:[]}
const input={message:'How does zoning affect costs?',facts:{parcel:'3787033'},history:[]}
const api=await import('./app/workshop/flow.mjs').catch(e=>{
  if(e.code!=='ERR_MODULE_NOT_FOUND') throw e
  return {}
})
function scenario(overrides={}) {
  const steps=[]
  const replies={intake:{roles:['regulation']},regulation:{...finding,consult:['finance']},
    finance: finding,audit:{decision:'PASS',issues:[],sources:[source],approved:['regulation','finance']},
    synthesis:{order:['finance','regulation']},...overrides}
  return {steps,run:()=>api.review(input,async(role,data)=>{
    steps.push(role)
    return typeof replies[role]==='function'?replies[role](data):replies[role]
  },async options=>api.calculate(options))}
}
test('consultation adds the requested specialist and audit precedes synthesis',async()=>{
  assert.ok(api.review,'workshop must coordinate review')
  const c=scenario()
  assert.equal((await c.run()).audit,'PASS')
  assert.deepEqual(c.steps,['intake','regulation','finance','audit','synthesis'])
})
test('contradiction sends only the affected specialist back for correction',async()=>{
  assert.ok(api.review)
  const c=scenario({audit:({revision})=> revision ?
    {decision:'PASS',approved:['regulation','finance'],sources:[source],issues:[]}:
    {decision:'REVISE',issues:['Cost conflicts with zoning'],revise:['finance']}})
  assert.equal((await c.run()).audit,'PASS')
  assert.equal(c.steps.filter(x=>x==='finance').length,2)
  assert.equal(c.steps.filter(x=>x==='regulation').length,1)
})
test('persistent disagreements stop after three revisions and withhold disputed claims',async()=>{
  assert.ok(api.review)
  const c=scenario({audit:{decision:'REVISE',issues:['Conflicting rules'],revise:['regulation']}})
  const res=await c.run()
  assert.equal(res.audit,'NEEDS_HUMAN_REVIEW')
  assert.doesNotMatch(res.reply,/district map/)
  assert.equal(c.steps.filter(x=>x==='audit').length,4)
  assert.ok(!c.steps.includes('synthesis'))
})
test('unsupported claims and missing evidence cannot pass',async()=>{
  assert.ok(api.review)
  for(const finance of [{...finding,sources:[]},{...finding,sources:[{...source,url:'javascript:alert(1)'}]}]){
    assert.equal((await scenario({finance}).run()).audit,'INSUFFICIENT_EVIDENCE')
  }
  const rejected=await scenario({audit:{decision:'INSUFFICIENT_EVIDENCE',issues:['Citation does not exist']}}).run()
  assert.doesNotMatch(rejected.reply,/district map/)
})
test('rank feasible options using sourced unit costs and inch-based constraints',()=>{
  assert.ok(api.calculate)
  const base={name:'small',depthIn:120,availableIn:120,areaSqFt:100,lowCents:20000,highCents:30000,rule:source,rate:source}
  const result=api.calculate({options:[{...base,name:'large',areaSqFt:150},{...base,name:'conflict',depthIn:121},base],preference:'cost'})
  assert.deepEqual(result.map(x=>x.name),['small','large','conflict'])
  assert.equal(result[0].lowUSD,20000)
  assert.equal(result[0].highUSD,30000)
  assert.equal(result[2].status,'CONFLICT')
  assert.equal(api.calculate({options:[{...base,availableIn:null}]})[0].status,'NEEDS_HUMAN_REVIEW')
})
test('duplicate requests reuse one job, and low credits stop work',async()=>{
  assert.ok(api.once)
  let calls=0
  const start=()=>api.once('same',async()=>++calls)
  assert.deepEqual(await Promise.all([start(),start()]),[1,1])
  assert.throws(()=>api.checkBalance(0,1))
  assert.throws(()=>api.checkBalance(NaN,1))
})

test('missing measurements prevent a PASS even if the auditor overlooks them',async()=>{
  const c=scenario({intake:{roles:['design']},design:{...finding,options:[{name:'garage',depthIn:120,areaSqFt:500}]},
    audit:{decision:'PASS',approved:['design'],issues:[],sources:[source]}})
  assert.equal((await c.run()).audit,'NEEDS_HUMAN_REVIEW')
  assert.ok(!c.steps.includes('synthesis'))
})
test('change to geometry invalidates its price before another audit',async()=>{
  const c=scenario({intake:{roles:['design','finance']},design:finding,
    audit:({revision})=>revision?{decision:'PASS',approved:['design','finance'],issues:[],sources:[source]}:
      {decision:'REVISE',revise:['design'],issues:['Correct depth']}})
  await c.run()
  assert.equal(c.steps.filter(s=>s==='finance').length,2)
})
test('a human escalation can release just the verified subset',async()=>{
  const out=await scenario({finance:{...finding,text:'Unverified cost'},audit:{decision:'NEEDS_HUMAN_REVIEW',
    issues:['Get a quote'],approved:['regulation'],sources:[source]}}).run()
  assert.match(out.reply,/district map/)
  assert.doesNotMatch(out.reply,/Unverified/)
})

const local=await import('./app/workshop/local.mjs').catch(e=>{
  if(e.code!=='ERR_MODULE_NOT_FOUND') throw e
  return {}
})
const lot={block_num:'0787',lot_num:'001',centroid_longitude:'-122.41',centroid_latitude:'37.77',zoning_code:'P'}
const code='https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-50175'
const records={
  '3i4a-hu95':[{zoning:'P',codesectio:'TBD',url:code}],
  'h9wh-cg3m':[{height:'65-X'}],
  'rxfc-8aap':[{name:'First',url:code},{name:'Second',url:code+'.invalid'}],
  'i98e-djp9':[{permit_number:'A',status:'filed',description:'omit me'}]
}
test('district, height, all special uses and permits have reproducible parcel-specific queries',async()=>{
  const packet=await local.guidance(lot,async id=>records[id])
  assert.equal(packet.status,'matched')
  assert.deepEqual(packet.zones.rows,[{zone:'P',section:null,url:code}])
  assert.deepEqual(packet.height.rows,['65-X'])
  assert.deepEqual(packet.special.rows,[{name:'First',url:code},{name:'Second',url:null}])
  for(const layer of [packet.zones,packet.height,packet.special]){
    assert.equal(new URL(layer.url).searchParams.get('$where'),"intersects(the_geom,'POINT(-122.41 37.77)')")
    assert.match(layer.date,/^\d{4}-\d{2}-\d{2}$/)
  }
  const params=new URL(packet.permits.url).searchParams
  assert.equal(params.get('block'),'0787')
  assert.equal(params.get('lot'),'001')
  assert.equal(packet.permits.rows[0].status,'filed')
  assert.doesNotMatch(JSON.stringify(packet),/omit me/)
})
test('failed layers differ from empty records, untrusted inputs never enter spatial filters',async()=>{
  const packet=await local.guidance(lot,async id=>{
    if(id==='h9wh-cg3m') throw Error('timeout')
    return []
  })
  assert.equal(packet.height.rows,null)
  assert.deepEqual(packet.special.rows,[])
  assert.equal(packet.status,'unverified')
  let calls=0
  const missing=await local.guidance({centroid_longitude:'0) OR true',centroid_latitude:37},async()=>calls++)
  assert.equal(missing.status,'unverified')
  assert.equal(calls,0)
})
test('independent map disagreement blocks regulatory release despite a model PASS',async()=>{
  const guidance=await local.guidance({...lot,zoning_code:'CMUO'},async id=>records[id])
  assert.equal(guidance.status,'conflict')
  const result=await api.review({...input,facts:{...input.facts,guidance}},async role=>({
    intake:{roles:['regulation']},regulation:finding,audit:{decision:'PASS',approved:['regulation'],sources:[source]},synthesis:{order:[]}
  })[role])
  assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
  assert.doesNotMatch(result.reply,/district map/)
})
test('late upstream consultation returns to the requester before review',async()=>{
  const c=scenario({intake:{roles:['finance']},finance:{...finding,consult:['regulation']},regulation:finding})
  await c.run()
  assert.deepEqual(c.steps,['intake','finance','regulation','finance','audit','synthesis'])
})

test('a rate without provenance or for a different proposal cannot pass',async()=>{
  for(const price of [{name:'A',lowCents:200,highCents:300},{name:'B',lowCents:200,highCents:300,rate:source},
    {name:'A',lowCents:300,highCents:200,rate:source}]){
    const c=scenario({intake:{roles:['regulation','design','finance']},regulation:{...finding,availableIn:120,rule:source},
      design:{...finding,options:[{name:'A',depthIn:100,areaSqFt:500}]},finance:{...finding,prices:[price]},
      audit:{decision:'PASS',approved:['regulation','design','finance'],issues:[],sources:[source]}})
    assert.equal((await c.run()).audit,'INSUFFICIENT_EVIDENCE')
  }
})
test('an authenticated local chat forwards server-derived layers and ignores supplied zoning',async t=>{
  const saved=process.env.PERMIT_WORKSHOP_SECRET
  process.env.PERMIT_WORKSHOP_SECRET='x'.repeat(32)
  t.after(()=>{if(saved===undefined) delete process.env.PERMIT_WORKSHOP_SECRET
    else process.env.PERMIT_WORKSHOP_SECRET=saved})
  let sent
  t.mock.method(globalThis,'fetch',async (request,init)=>{
    const url=new URL(request)
    if(url.hostname==='127.0.0.1'){
      sent=JSON.parse(init.body)
      return new Response('{}\n',{headers:{'content-type':'application/x-ndjson'}})
    }
    const id=url.pathname.split('/').pop().split('.')[0]
    return Response.json(id==='acdm-wktn'?[{...lot,data_as_of:'2026-12-13'}]:records[id])
  })
  const host='localhost:3200',origin='http://'+host
  const result=await POST(new Request(origin+'/api/president',{method:'POST',headers:{origin,host,'content-type':'application/json'},
    body:JSON.stringify({message:'Zoning?',address:'400 Van Ness Ave',id:'454341',conversation:crypto.randomUUID(),
      requestId:crypto.randomUUID(),facts:{zoningCode:'fake'}})}))
  assert.equal(result.status,200)
  assert.equal(sent.facts.guidance.zones.rows[0].zone,'P')
  assert.equal(sent.facts.parcel,'0787001')
  assert.equal(sent.facts.zoningCode,'P')
})

test('failed overlays cannot silently clear a proposal, even when base zoning matches',async()=>{
  const guidance=await local.guidance(lot,async id=>{
    if(id==='rxfc-8aap') throw Error('offline')
    return records[id]
  })
  const result=await api.review({...input,facts:{...input.facts,guidance}},async role=>({
    intake:{roles:['regulation']},regulation:finding,audit:{decision:'PASS',approved:['regulation'],sources:[source]},synthesis:{order:[]}
  })[role])
  assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
  assert.match(result.issues.join(' '),/special.use/i)
})

test('a verified estimate exposes both calculation sources for homeowner inspection',async()=>{
  const rule={...source,url:code}
  const rate={...source,url:'https://feecalculator.sfplanning.org/'}
  const c=scenario({intake:{roles:['finance','design','regulation']},regulation:{...finding,availableIn:120,rule},
    design:{...finding,options:[{name:'A',depthIn:100,areaSqFt:500}]},
    finance:{...finding,prices:[{name:'A',lowCents:200,highCents:300,rate}]},
    audit:{decision:'PASS',approved:['regulation','design','finance'],issues:[],sources:[source]}})
  const result=await c.run()
  assert.deepEqual(c.steps,['intake','regulation','design','finance','audit','synthesis'])
  assert.ok(result.sources.some(s=>s.url===rule.url))
  assert.ok(result.sources.some(s=>s.url===rate.url))
})

test('Neon lookup only receives fixed city and bounded search terms, never raw chat or secrets',async()=>{
  const {references}=await import('./app/workshop/references.mjs')
  let args
  const facts={zoningCode:'CMUO',guidance:{special:{rows:[{name:'Central SoMa'}]}}}
  const found=await references(facts,'At 425 Brannan, email me@test.com about ADU fees and setbacks',async (...params)=>{
    args=params
    return [{title:'ADU',url:'https://sfplanning.org/permits'}]
  })
  assert.equal(found.rows[0].title,'ADU')
  assert.deepEqual(args,['us-ca-sf','CMUO','adu fees setbacks',['Central SoMa']])
  assert.equal((await references(facts,'fees',async()=>{throw Error('private') })).status,'unavailable')
})

test('section searches pass only explicit code numbers, dropping addresses and phone numbers',async()=>{
  const {references}=await import('./app/workshop/references.mjs')
  let terms
  await references({guidance:{}},'425 Brannan St under §134.1 or Section 830, 415-555-0000',async (...args)=>{
    terms=args[2]
    return []
  })
  assert.equal(terms,'134.1 830')
})

test('everyday project questions produce narrow public topics without sending the chat',async()=>{
  const {references}=await import('./app/workshop/references.mjs')
  for(const [message,topic] of [
    ['Can I build a granny flat in the backyard?', 'adu'],
    ['How tall can I go?', 'height'],
    ['Can I add a storey?', 'height'],
    ['Do I need to tell my neighbors?', 'notification'],
    ['How much would this run me?', 'fees'],
    ['How far can I extend out back?', 'rear'],
    ['How many cars can I park?', 'parking'],
    ['Does the in-law unit need its own exit?', 'egress'],
    ['What about FAR?', 'ratio'],
    ['Can I turn my garage into an apartment?', 'conversion'],
    ['Can I tear it down?', 'demolition']
  ]){
    let terms
    await references({guidance:{}},message,async (city,zone,query)=>{terms=query;return []})
    assert.ok(terms.split(' ').includes(topic),message+' → '+terms)
  }
})

test('temporary lookup failures retry once, permission failures and aborted requests never retry',async()=>{
  const {references}=await import('./app/workshop/references.mjs')
  const facts={zoningCode:'CMUO',guidance:{}}
  for(const [code,count] of [['UND_ERR_CONNECT_TIMEOUT',2],['ECONNRESET',2],['42501',1]]){
    let calls=0
    const result=await references(facts,'costs',async()=>{
      if(++calls===1) throw Object.assign(Error('network'),{sourceError:{cause:{code}}})
      return [{title:'Estimate',url:'https://sfplanning.org/permits'}]
    })
    assert.equal(calls,count)
    assert.equal(result.status,count===2?'indexed':'unavailable')
  }
  let attempts=0
  await references(facts,'costs',async()=>{attempts++;throw new DOMException('expired','TimeoutError')})
  assert.equal(attempts,2)
  const controller=new AbortController()
  controller.abort()
  await assert.rejects(references(facts,'costs',async()=>{throw Error('must not call')},controller.signal),{name:'AbortError'})
})

test('a transient parcel lookup failure retries within the original budget and respects cancellation',async t=>{
  const {lookup}=await import('./app/api/lot/lookup.js')
  let count=0
  t.mock.method(globalThis,'fetch',async()=>{
    if(++count===1) throw new DOMException('timeout','TimeoutError')
    return Response.json([{zoning_code:'CMUO'}])
  })
  const lot=await lookup('3787033','workshop')
  assert.equal(lot.zoning_code,'CMUO')
  assert.equal(count,2)
  await assert.rejects(lookup('3787033','workshop',AbortSignal.abort()),{name:'AbortError'})
  assert.equal(count,2)
})

test('DataSF requests reuse one connection at a time and retry failures behind untouched layers',async()=>{
  const order=[]
  let active=0,peak=0
  const packet=await local.guidance(lot,async id=>{
    order.push(id)
    peak=Math.max(peak,++active)
    await new Promise(resolve=>setImmediate(resolve))
    active--
    if(id==='3i4a-hu95'&&order.filter(x=>x===id).length===1) throw new DOMException('expired','TimeoutError')
    return records[id]
  })
  assert.equal(peak,1)
  assert.equal(packet.status,'matched')
  assert.deepEqual(order,['3i4a-hu95','h9wh-cg3m','rxfc-8aap','i98e-djp9','3i4a-hu95'])
})
