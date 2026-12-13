import test from 'node:test'
import assert from 'node:assert/strict'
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
