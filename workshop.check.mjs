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

const source={version:'test-v1',url:'https://sfplanning.org/',date:'2026-12-13',evidence:'District map'}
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
  },async options=>fixtureVerification(options))}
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
  const base={name:'small',depthIn:120,availableIn:120,areaSqFt:100,lowCents:20000,highCents:30000,rule:source,rate:{...source,evidence:'$200–$300 per square foot'}}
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
  const rate={...source,evidence:'$2–$3 per square foot',url:'https://feecalculator.sfplanning.org/'}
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

test('follow-up retrieval keeps only the latest relevant user project and drops personal text',async()=>{
  const {references}=await import('./app/workshop/references.mjs')
  const history=[
    {role:'user',text:'I also have a garage at 425 Brannan St'},
    {role:'user',text:'Could I build a granny flat? Email alex@example.com about §134'},
    {role:'assistant',text:'Consider a roof deck and §830.'}
  ]
  const lookup=async message=>{
    let terms
    await references({guidance:{}},message,async (city,zone,q)=>{terms=q;return []},undefined,history)
    return terms
  }
  assert.match(await lookup('What would that cost?'),/\badu\b/)
  assert.doesNotMatch(await lookup('What would that cost?'),/425|Brannan|alex|134|830|deck|roof|garage/i)
  assert.doesNotMatch(await lookup('What would a new kitchen cost?'),/adu/)
  assert.doesNotMatch(await lookup('How much would that roof cost?'),/adu/)
  assert.doesNotMatch(await lookup(''),/adu/)
})

const ring=[[-122.41,37.77],[-122.41,37.78],[-122.42,37.78],[-122.41,37.77]]
test('screen the complete mapped parcel including holes and separate pieces',async()=>{
  const shifted=offset=>ring.map(([x,y])=>[x+offset,y])
  const hole=[[-122.412,37.775],[-122.412,37.776],[-122.413,37.776],[-122.412,37.775]]
  const shape={type:'MultiPolygon',coordinates:[[ring,hole],[shifted(0.1)]]}
  const packet=await local.guidance({...lot,shape},async id=>records[id])
  for(const layer of [packet.zones,packet.height,packet.special]){
    const filter=new URL(layer.url).searchParams.get('$where')
    assert.match(filter,/MULTIPOLYGON\(\(\(-122.41 37.77/)
    assert.match(filter,/\),\(-122.412 37.775/)
    assert.match(filter,/\)\),\(\(/)
    assert.equal(layer.scope,'boundary')
  }
  assert.match(packet.scope,/touch/i)
})

test('fallback is explicit per layer and malformed geometry never enters filters',async()=>{
  const shape={type:'Polygon',coordinates:[ring]}
  const packet=await local.guidance({...lot,shape},async(id,params)=>{
    if(id==='rxfc-8aap'&&params.$where.includes('POLYGON')) throw Error('rejected')
    return records[id]
  })
  assert.equal(packet.zones.scope,'boundary')
  assert.equal(packet.special.scope,'centroid')
  assert.match(packet.scope,/centroid/i)
  for(const invalid of [ring.slice(0,-1),[ring[0],['-122) OR true',37],ring[2],ring[0]],Array(500).fill(ring[0])]){
    const result=await local.guidance({...lot,shape:{...shape,coordinates:[invalid]}},async id=>records[id])
    assert.equal(result.zones.scope,'centroid')
    assert.match(result.zones.url,/POINT/)
  }
})

test('two different height districts cannot silently clear a design',async()=>{
  const guidance=await local.guidance({...lot,shape:{type:'Polygon',coordinates:[ring]}},
    async id=>id==='h9wh-cg3m'?[{height:'65-X'},{height:'80-X'}]:records[id])
  const result=await api.review({...input,facts:{...input.facts,guidance}},async role=>({
    intake:{roles:['regulation']},regulation:finding,audit:{decision:'PASS',approved:['regulation'],sources:[source]},synthesis:{order:[]}
  })[role])
  assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
  assert.match(result.issues.join(' '),/height/i)
})

test('a recalled design and estimate are never passed as current to a revision',async()=>{
  const c=scenario({intake:{roles:['regulation','design','finance']},regulation:finding,
    design:({findings,revision,previous})=>{
      if(revision){
        assert.equal(findings.design,undefined)
        assert.equal(findings.finance,undefined)
        assert.equal(previous.text,'old design')
        assert.equal(findings.regulation,finding)
      }
      return {...finding,text:revision?'new design':'old design'}
    },finance:({findings,revision,previous})=>{
      if(revision){
        assert.equal(findings.design.text,'new design')
        assert.equal(findings.finance,undefined)
        assert.equal(previous.text,'old price')
      }
      return {...finding,text:revision?'new price':'old price'}
    },audit:({revision})=>revision?{decision:'PASS',approved:['regulation','design','finance'],sources:[source]}:
      {decision:'REVISE',revise:['design'],issues:['Correct scope']}})
  const result=await c.run()
  assert.equal(result.audit,'PASS')
  assert.doesNotMatch(result.reply,/old/)
})

test('Sandbox evidence must match parcel, revision, current proposal and arithmetic before release',async()=>{
  const replies={intake:{roles:['regulation','design','finance']},regulation:{...finding,availableIn:120,rule:source},
    design:{...finding,options:[{name:'A',depthIn:90,areaSqFt:500}]},
    finance:{...finding,prices:[{name:'A',lowCents:200,highCents:300,rate:{...source,evidence:'$2–$3 per square foot'}}]},
    audit:{decision:'PASS',approved:['regulation','design','finance'],sources:[source]},synthesis:{order:['design']}}
  for(const change of [{parcel:'other'},{revision:4},{areaSqFt:1},{lowUSD:1},{status:'CONFLICT'},null]){
    const result=await api.review(input,async stage=>replies[stage],async payload=>
      change?[{...fixtureVerification(payload)[0],...change}]:[])
    assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
    assert.doesNotMatch(result.reply,/district map/)
  }
  const ok=await api.review(input,async stage=>replies[stage],async payload=>JSON.parse(JSON.stringify(fixtureVerification(payload))))
  assert.equal(ok.audit,'PASS')
  assert.equal(ok.calculations[0].parcel,input.facts.parcel)
  assert.equal(ok.calculations[0].revision,0)
})

test('a failed independent check sends the proposal to a human without releasing the unchecked result',async()=>{
  const result=await api.review(input,async stage=>({
    intake:{roles:['design']},design:{...finding,options:[{name:'A',depthIn:80,areaSqFt:420}]}
  })[stage],async()=>{throw Error('Sandbox timeout')})
  assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
  assert.match(result.issues.join(' '),/check/i)
  assert.doesNotMatch(result.reply,/district map/)
})

test('transient map errors retry the full parcel before degrading to its centroid',async()=>{
  for(const error of [new DOMException('slow','TimeoutError'),new TypeError('fetch failed'),Object.assign(Error('gateway'),{status:503})]){
    const requests=[]
    const result=await local.guidance({...lot,shape:{type:'Polygon',coordinates:[ring]}},async (id,params)=>{
      if(id==='3i4a-hu95'){
        requests.push(params.$where)
        if(requests.length===1) throw error
      }
      return records[id]
    })
    assert.equal(result.zones.scope,'boundary')
    assert.equal(requests.length,2)
    assert.equal(requests[0],requests[1])
  }
})

test('a centroid match alone cannot clear zoning or design',async()=>{
  const guidance=await local.guidance({...lot,shape:{type:'Polygon',coordinates:[ring]}},async(id,p)=>{
    if(id==='3i4a-hu95'&&p.$where.includes('POLYGON')) throw Object.assign(Error('rejected'),{status:400})
    return records[id]
  })
  assert.equal(guidance.status,'matched')
  for(const role of ['regulation','design']){
    const result=await api.review({...input,facts:{...input.facts,guidance}},async stage=>({
      intake:{roles:[role]},[role]:finding,audit:{decision:'PASS',approved:[role],sources:[source]},synthesis:{order:[role]}
    })[stage])
    assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
    assert.match(result.issues.join(' '),/boundary/i)
  }
})

test('design-only checks require the named floor area even without a cost request',async()=>{
  for(const option of [{name:'A',depthIn:90},{name:'A',areaSqFt:0,depthIn:90},{name:'',areaSqFt:50,depthIn:90}]){
    const result=await scenario({intake:{roles:['regulation','design']},regulation:{...finding,availableIn:120,rule:source},
      design:{...finding,options:[option]},audit:{decision:'PASS',approved:['regulation','design'],sources:[source]}}).run()
    assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
  }
})

test('synthesis receives current intent and conversation when prioritizing approved findings',async()=>{
  const message='Start with the permit rules, then cost.'
  const history=[{role:'user',text:'Build an ADU'}]
  const result=await api.review({...input,message,history},async (stage,payload)=>{
    if(stage==='synthesis'){
      assert.equal(payload.message,message)
      assert.deepEqual(payload.history,history)
      return {order:['regulation']}
    }
    return {intake:{roles:['regulation']},regulation:finding,audit:{decision:'PASS',approved:['regulation'],sources:[source]}}[stage]
  })
  assert.equal(result.audit,'PASS')
})

test('a generic citation cannot support a standalone dollar amount even with Frost approval',async()=>{
  for(const text of ['The ADU will cost exactly $100,000.','Budget USD 50000.','Estimate 50,000 dollars.']){
    const result=await scenario({intake:{roles:['finance']},finance:{...finding,text},
      audit:{decision:'PASS',approved:['finance'],sources:[source]}}).run()
    assert.equal(result.audit,'INSUFFICIENT_EVIDENCE')
    assert.doesNotMatch(result.reply,/100,000|50000|50,000/)
  }
  const fee={...source,evidence:'Planning application fee $350 for this category.'}
  const result=await scenario({intake:{roles:['finance']},finance:{...finding,text:'The listed application fee is $350.',sources:[fee]},
    audit:{decision:'PASS',approved:['finance'],sources:[source]}}).run()
  assert.equal(result.audit,'PASS')
})

test('project terms match city guides without leaking an address or inheriting a different project',async()=>{
  const {references}=await import('./app/workshop/references.mjs')
  for(const [question,term] of [
    ['How much to replace my roof?', 'reroofing'],
    ['How much to re-roof?', 'reroofing'],
    ['How much for roof decks?', 'deck'],
    ['How much for a new bath?', 'bath'],
    ['How much to replace a window?', 'replacement'],
    ['How much to redo the siding?', 'siding'],
    ['How much for photovoltaic panels?', 'solar'],
    ['How much is floodplain review?', 'management']
  ]){
    let terms
    await references({guidance:{}},question+' 425 Brannan St',async (city,zone,q)=>{terms=q;return []},
      undefined,[{role:'user',text:'Add an ADU'}])
    assert.ok(terms.split(' ').includes(term),question)
    assert.doesNotMatch(terms,/adu|425|brannan/i)
  }
})

function depthCase({version='edition-1',depthIn=120,change=x=>x,revise=false}={}){
  const stages=[],audits=[]
  const rule={...source,version}
  const run=()=>api.review(input,async(stage,context)=>{
    stages.push(stage)
    if(stage==='intake')return {roles:['regulation','design','finance']}
    if(stage==='regulation')return {...finding,availableIn:120,rule}
    if(stage==='design')return {...finding,options:[{name:'A',areaSqFt:500,depthIn:context.revision?120:depthIn}]}
    if(stage==='finance')return {...finding,prices:[{name:'A',lowCents:200,highCents:300,rate:{...source,evidence:'$2–$3 per square foot'}}]}
    if(stage==='audit'){
      audits.push(context.calculations[0])
      if(revise&&!context.revision)return {decision:'REVISE',revise:['design'],issues:['Remove one inch.']}
      return {decision:'PASS',approved:['regulation','design','finance'],issues:[],sources:[source]}
    }
    return {order:['design']}
  },async payload=>change(fixtureVerification(payload)))
  return {run,stages,audits}
}

function fixtureVerification(payload){
  return api.calculate(payload).map(row=>({...row,lean:{
    parcel:row.parcel,name:row.name,revision:row.revision,areaSqFt:row.areaSqFt,
    ruleVersion:row.rule?.version,ruleURL:row.rule?.url,depthIn:row.depthIn,
    availableIn:row.availableIn,status:row.status
  }}))
}

test('Frost receives Lean exact fit and JavaScript prices, then a one-inch repair is reverified',async()=>{
  for(const depthIn of [120,121]){
    const c=depthCase({depthIn,revise:depthIn===121})
    const result=await c.run()
    assert.equal(result.audit,'PASS')
    assert.deepEqual(c.audits.map(r=>[r.lean.status,r.lean.depthIn,r.lean.revision]),depthIn===120?
      [['PASS',120,0]]:[['CONFLICT',121,0],['PASS',120,1]])
    assert.equal(c.stages.filter(s=>s==='finance').length,c.audits.length)
    assert.deepEqual([result.calculations[0].lowUSD,result.calculations[0].highUSD],[1000,1500])
  }
})

test('missing or mismatched Lean evidence never reaches Frost or synthesis',async()=>{
  for(const change of [rows=>rows.map(({lean,...row})=>row),()=>{throw Error('offline')},
    ...Object.entries({parcel:'another',name:'B',areaSqFt:1,revision:1,ruleVersion:'old',
      ruleURL:'https://example.org',depthIn:119,availableIn:130,status:'CONFLICT'})
      .map(([field,value])=>rows=>{rows[0].lean[field]=value;return rows})]){
    const c=depthCase({change})
    assert.equal((await c.run()).audit,'NEEDS_HUMAN_REVIEW')
    assert.equal(c.audits.length,0)
    assert.ok(!c.stages.includes('synthesis'))
  }
})

test('missing version stops before audit and a Frost PASS cannot override a Lean conflict',async()=>{
  const missing=depthCase({version:' '})
  assert.equal((await missing.run()).audit,'NEEDS_HUMAN_REVIEW')
  assert.equal(missing.audits.length,0)
  const conflict=depthCase({depthIn:121})
  assert.equal((await conflict.run()).audit,'NEEDS_HUMAN_REVIEW')
  assert.equal(conflict.audits[0].lean.status,'CONFLICT')
  assert.ok(!conflict.stages.includes('synthesis'))
})

test('dropping the disputed option during a repair cannot bypass the Lean recheck',async()=>{
  for(const options of [undefined,[],[{name:'Other',depthIn:120,areaSqFt:100}]]){
    const c=scenario({intake:{roles:['regulation','design']},
      regulation:{...finding,availableIn:120,rule:source},
      design:({revision})=>({...finding,options:revision?options:[{name:'A',depthIn:121,areaSqFt:100}]}),
      audit:({revision})=>revision?{decision:'PASS',approved:['regulation','design'],sources:[source]}:
        {decision:'REVISE',revise:['design'],issues:['Trim A']}})
    assert.equal((await c.run()).audit,'NEEDS_HUMAN_REVIEW')
    assert.ok(!c.steps.includes('synthesis'))
  }
})

test('144 inches cannot pass a 120-inch limit even when Frost approves all findings',async()=>{
  const c=depthCase({depthIn:144})
  const result=await c.run()
  assert.equal(c.audits[0].lean.status,'CONFLICT')
  assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
  assert.ok(!c.stages.includes('synthesis'))
})

test('each specialist must substantiate dollar claims in text and assumptions, even on partial release',async()=>{
  for(const role of ['design','research','regulation','finance']){
    for(const fields of [{text:'This costs $75000.'},{assumptions:['Budget USD 75,000.']},
      {text:'Budget 75k dollars.'},{text:'Expect $350–75,000.'}]){
      const fee={...source,evidence:'Application fee $350.'}
      const c=scenario({intake:{roles:[role]},[role]:{...finding,sources:[fee],...fields},
        audit:{decision:'PASS',approved:[role],issues:[],sources:[source]}})
      const result=await c.run()
      assert.equal(result.audit,'INSUFFICIENT_EVIDENCE',role+JSON.stringify(fields))
      assert.ok(!c.steps.includes('synthesis'))
    }
  }
  const c=scenario({intake:{roles:['design','finance']},design:{...finding,text:'It costs $75000.'},
    finance:{...finding,sources:[{...source,evidence:'Other work $75000.'}]},
    audit:{decision:'NEEDS_HUMAN_REVIEW',approved:['design'],issues:['Check price'],sources:[source]}})
  const result=await c.run()
  assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
  assert.doesNotMatch(JSON.stringify(result),/75000/)
})

test('verified costs must use both cited per-square-foot endpoints for the same revision',async()=>{
  for(const [evidence,want] of [
    ['District map','INSUFFICIENT_EVIDENCE'],
    ['Filing fees $2 to $3 per permit','INSUFFICIENT_EVIDENCE'],
    ['$2 to $5 per square foot','INSUFFICIENT_EVIDENCE'],
    ['$2–$3 per square foot','PASS']
  ]){
    const rate={...source,evidence}
    const result=await scenario({intake:{roles:['regulation','design','finance']},
      regulation:{...finding,availableIn:120,rule:source},
      design:{...finding,options:[{name:'A',areaSqFt:500,depthIn:120}]},
      finance:{...finding,text:'A costs $1,000–$1,500.',prices:[{name:'A',lowCents:200,highCents:300,rate}]},
      audit:{decision:'PASS',approved:['regulation','design','finance'],sources:[source]}}).run()
    assert.equal(result.audit,want,evidence)
    if(want!=='PASS')assert.equal(result.calculations,undefined)
  }
})

test('a fit claim cannot skip the check or contradict checked depth or rule in prose',async()=>{
  const option={name:'Rear A',areaSqFt:120,depthIn:120}
  for(const [fields,regulation,want] of [
    [{text:'Rear A is 144 inches deep and fits.'},{},'NEEDS_HUMAN_REVIEW'],
    [{options:[],text:'The 12-foot-deep addition fits.'},{},'NEEDS_HUMAN_REVIEW'],
    [{options:[option],text:'Rear A is 144 inches deep and fits.'},{},'NEEDS_HUMAN_REVIEW'],
    [{options:[option],assumptions:['Depth: 12 feet.']},{},'NEEDS_HUMAN_REVIEW'],
    [{options:[option]},{text:'The maximum depth is 110 inches.'},'NEEDS_HUMAN_REVIEW'],
    [{options:[option]},{rule:{...source,evidence:'The maximum depth is 110 inches.'}},'NEEDS_HUMAN_REVIEW'],
    [{options:[option],text:'Rear A is 10 feet deep and fits.',assumptions:['Width 144 inches.']},{text:'The maximum depth is 120 inches.'},'PASS']
  ]){
    const c=scenario({intake:{roles:['regulation','design']},
      regulation:{...finding,availableIn:120,rule:source,...regulation},design:{...finding,...fields},
      audit:{decision:'PASS',approved:['regulation','design'],sources:[source]}})
    assert.equal((await c.run()).audit,want,JSON.stringify(fields))
  }
})

test('a unit rate cannot be used as a flat price, and amounts cannot migrate between specialists',async()=>{
  const rate={...source,evidence:'$150/sq ft'}
  for(const role of ['finance','design']){
    const c=scenario({intake:{roles:['finance','design']},
      design:role==='design'?{...finding,text:'This costs $150.'}:finding,
      finance:{...finding,text:role==='finance'?'Total $150.':'Rate $150/sq ft.',sources:[rate]},
      audit:{decision:'PASS',approved:['finance','design'],sources:[source]}})
    assert.equal((await c.run()).audit,'INSUFFICIENT_EVIDENCE')
  }
})

test('calculation refuses invented or wrong-unit rates even before audit',()=>{
  for(const [evidence,low,high,want] of [['District map',200,300,null],['$2–3 per permit',200,300,null],
    ['$2–3/ft²',200,300,1000],['$2.50/sq ft',250,250,1250],['$2 to $3 per sq. ft.',200,300,1000]]){
    const [r]=api.calculate({options:[{areaSqFt:500,lowCents:low,highCents:high,rate:{...source,evidence}}]})
    assert.equal(r.lowUSD,want,evidence)
  }
})

test('an unsupported amount cannot escape through audit issues, option labels or a contradictory review note',async()=>{
  const out=await scenario({audit:{decision:'INSUFFICIENT_EVIDENCE',issues:['Budget $75000.']}}).run()
  assert.doesNotMatch(JSON.stringify(out),/75000/)
  for(const [name,depthIn] of [['A $75000',120],['A',144]]){
    const result=await scenario({intake:{roles:['design','regulation']},regulation:{...finding,availableIn:120,rule:source},
      design:{...finding,options:[{name,depthIn,areaSqFt:120}]},
      audit:{decision:'PASS',approved:['design','regulation'],sources:[source],issues:depthIn>120?['This fits as proposed.']:[]}}).run()
    assert.doesNotMatch(JSON.stringify(result),/75000|fits as proposed/)
    assert.notEqual(result.audit,'PASS')
  }
})

test('a first-pass fit cannot silently replace an explicitly requested depth',async()=>{
  for(const depth of [120,144]){
    const result=await api.review({...input,message:'Does Rear A with proposed depth '+depth+' inches fit a depth limit of 120 inches?'},async stage=>({
      intake:{roles:['regulation','design']},regulation:{...finding,availableIn:120,rule:source},
      design:{...finding,text:'Rear A fits.',options:[{name:'Rear A',depthIn:120,areaSqFt:500}]},
      audit:{decision:'PASS',approved:['regulation','design'],sources:[source]},synthesis:{order:['design']}
    })[stage],async payload=>fixtureVerification(payload))
    assert.equal(result.audit,depth===120?'PASS':'NEEDS_HUMAN_REVIEW')
  }
})

test('the original proposal, brief cap and named alternative stay bound to their measurements',async()=>{
  const options=[{name:'Rear A',depthIn:120,areaSqFt:120},{name:'Rear B',depthIn:110,areaSqFt:110}]
  for(const [message,design,limit] of [
    ['Check proposal Rear A, 144 inches deep, against the brief 120-inch cap.',{options,text:'The proposal fits.'},120],
    ['Check depth 144 inches against a depth cap of 120 inches.',{options:[{...options[0],depthIn:144}]},150],
    ['Check designs.',{options,text:'Rear A is 110 inches deep and fits.'},120],
    ['Check designs.',{text:'The 144-inch proposed rear addition is feasible within the 120-inch cap.'},120]
  ]){
    const result=await api.review({...input,message},async stage=>({
      intake:{roles:['regulation','design']},regulation:{...finding,availableIn:limit,rule:source},
      design:{...finding,...design},audit:{decision:'PASS',approved:['regulation','design'],sources:[source]},synthesis:{order:['design']}
    })[stage],async payload=>fixtureVerification(payload))
    assert.equal(result.audit,'NEEDS_HUMAN_REVIEW',message+design.text)
  }
})

test('unsupported monetary wording and changed fee units cannot reuse a flat amount',async()=>{
  for(const text of ['This costs seventy-five thousand dollars.','Budget 75 grand.','Budget $350 per hour.']){
    const result=await scenario({intake:{roles:['design']},design:{...finding,text,sources:[{...source,evidence:'Flat fee $350.'}]},
      audit:{decision:'PASS',approved:['design'],sources:[source]}}).run()
    assert.equal(result.audit,'INSUFFICIENT_EVIDENCE',text)
  }
})

test('production streams the selected parcel to the hosted Workshop only on trusted origins',async t=>{
  const {workshop}=await import('./app/workshop/request.mjs')
  const saved=process.env
  process.env={...saved,VERCEL:'1',VERCEL_ENV:'production',PERMIT_WORKSHOP_SECRET:'x'.repeat(32)}
  t.after(()=>{process.env=saved})
  const host='permitclaus.nirmalhk7.com'
  let runs=0
  const send=(origin='https://'+host)=>workshop(new Request('https://'+host+'/api/president',{
    method:'POST',headers:{host,origin,'content-type':'application/json'},
    body:JSON.stringify({message:'Which district?',address:'400 Van Ness Ave',id:'454341',
      conversation:crypto.randomUUID(),requestId:crypto.randomUUID(),probe:true,facts:{parcel:'other'}})
  }),false,async input=>{
    runs++
    assert.equal(input.facts.parcel,'0787001')
    assert.equal(input.probe,undefined)
    assert.match(input.requestId,/^[a-f0-9]{32}$/)
    return new Response('{"activity":"PermitClaus · intake"}\n', {headers:{'content-type':'application/x-ndjson'}})
  })
  t.mock.method(globalThis,'fetch',async request=>{
    const url=new URL(request)
    assert.equal(url.hostname,'data.sf.gov')
    const id=url.pathname.split('/').pop().split('.')[0]
    return Response.json(id==='acdm-wktn'?[{...lot,data_as_of:'2026-12-13'}]:records[id])
  })
  assert.equal((await send('https://evil.example')).status,403)
  process.env.VERCEL_ENV='preview'
  assert.equal((await send()).status,403)
  process.env.VERCEL_ENV='production'
  const result=await send()
  assert.equal(result.status,200)
  assert.match(await result.text(),/intake/)
  assert.equal(runs,1)
})
