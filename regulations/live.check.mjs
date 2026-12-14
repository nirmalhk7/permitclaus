// Public records only. Run explicitly with node --env-file=.env.local --test regulations/live.check.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {neon} from '@neondatabase/serverless'
import {lookup} from '../app/api/lot/lookup.js'
import {guidance} from '../app/workshop/local.mjs'
import {references} from '../app/workshop/references.mjs'

test('live Neon role is read-only at both transaction and grant levels',async()=>{
  const reader=process.env.PERMIT_READER_URL
  assert.equal(new URL(reader).username,'permit_reader')
  const sql=neon(reader,{fetchOptions:{signal:AbortSignal.timeout(15000)}})
  const [r]=await sql`select current_user, current_setting('transaction_read_only') as readonly,
    has_table_privilege('regulations.catalog','INSERT,UPDATE,DELETE,TRUNCATE') as writable,
    has_schema_privilege('regulations','CREATE') as ddl from regulations.catalog limit 1`
  assert.deepEqual(r,{current_user:'permit_reader',readonly:'on',writable:false,ddl:false})
  await assert.rejects(sql`delete from regulations.catalog where false`.then(x=>x),
    error=>['42501','25006'].includes(error.code))
  const rows=await sql`select * from regulations.lookup('unknown','CMUO','fees',array[]::text[])`
  assert.deepEqual(rows,[])
})
for(const [parcel,zone] of [['3787033','CMUO'],['0787001','P']]){
  test('live parcel → DataSF → Neon '+parcel,async()=>{
    const lot=await lookup(parcel,'workshop')
    const packet=await guidance(lot)
    assert.equal(lot.zoning_code,zone)
    assert.equal(packet.status,'matched')
    for(const layer of [packet.zones,packet.height,packet.special]) assert.equal(layer.scope,"boundary")
    assert.ok(packet.height.rows?.length)
    assert.ok(packet.special.rows)
    assert.ok(packet.permits.rows)
    const result=await references({zoningCode:zone,guidance:packet},'§134.1 and section 830, fees')
    assert.equal(result.status,'indexed')
    assert.ok(result.rows.some(r=>r.title.startsWith(zone+' ')))
    assert.ok(result.rows.some(r=>r.title.startsWith('SF Planning §134.1 ')))
    assert.ok(result.rows.some(r=>r.title.startsWith('SF Planning §830 ')))
    if(zone==='CMUO') assert.ok(result.rows.some(r=>r.title==='Central SoMa'))
    assert.ok(result.rows.every(r=>r.url.startsWith('https://')&&r.observed&&r.origin))
  })
}

test('homeowner wording and exact sections retrieve specific leads on Neon',async()=>{
  const facts={zoningCode:'RH-1',guidance:{}}
  for(const [message,pattern] of [
    ['Can I build a granny flat?',/\badu\b|accessory dwelling/i],
    ['How tall can I go?',/height/i],
    ['How far can I extend out back?',/§134 /],
    ['Do I have to tell my neighbors?',/notification/i],
    ['How much would this run me?',/fee|cost/i],
    ['How many cars can I park?',/parking/i],
    ['section 303',/§303 /],['§701',/§701 /],['§201',/§201 /],['§150',/§150 /]
  ]){
    const result=await references(facts,message)
    assert.ok(result.rows.slice(0,10).some(r=>pattern.test(r.title)),message)
  }
})

test('live Neon returns role-specific primary sources even when a broad query fills the result window',async()=>{
  const result=await references({zoningCode:'CMUO',guidance:{}},'What would that cost?',undefined,undefined,
    [{role:'user',text:'Can I add a granny flat?'}])
  assert.equal(result.status,'indexed')
  assert.ok(result.rows.some(r=>/adu|accessory dwelling/i.test(r.title)))
  for(const [stage,pattern] of Object.entries({
    suggestions:/zoning/i,intake:/permits/i,research:/active and retired parcels/i,
    regulation:/SF Planning Code/i,design:/design guidelines/i,finance:/fee calculator/i,
    audit:/interpretations/i,synthesis:/permits/i
  })){
    const leads=result.leads[stage]
    assert.ok(leads.some(r=>pattern.test(r.title)),stage)
    assert.ok(leads.length<=5)
    assert.equal(new Set(leads.map(r=>r.url)).size,leads.length)
    assert.ok(leads.every(r=>r.observed&&r.origin&&r.url.startsWith('https://')&&r.kind!=='archive'))
  }
})

test('construction logistics and fire questions retrieve the issuing agency',async()=>{
  for(const [question,url] of [
    ['Can I put scaffolding on the sidewalk?',/sfpublicworks\.org\/services\/permits\/street-space$/],
    ['I need a dumpster for debris',/sfpublicworks\.org\/services\/permits\/debris-box-permit$/],
    ['What about a fire sprinkler permit?',/sf\.gov\/get-a-fire-sprinkler-permit$/],
    ['What does SFFD bulletin 2.04 cover?',/sf-fire\.org\/media\/\d+$/],
    ['Do I need a permit for a fire alarm?',/sf\.gov\/get-a-fire-alarm-permit$/]
  ]){
    const result=await references({guidance:{},zoningCode:'CMUO'},question)
    assert.ok(result.rows.slice(0,12).some(r=>url.test(r.url)&&(!question.includes('2.04')||r.title.includes('2.04'))),question)
  }
})

test('home projects retrieve their specific city instructions in the first ten results',async()=>{
  for(const [question,path] of [
    ['Do I need a permit to replace my roof?', '/apply-reroofing-permit'],
    ['Can I remodel my bathroom?', '/apply-kitchen-or-bath-remodel-permit'],
    ['What is the title and link of the official SF Planning resource about decks and roof decks? I just want the city design guide to read. No feasibility, regulations or proposed dimensions.', '/resource/decks-and-roof-decks'],
    ['May I add a roof deck?', '/resource/decks-and-roof-decks'],
    ['Can I replace a window?', '/window-replacement'],
    ['What about a solar panel permit?', '/step-by-step--get-permit-solar-photovoltaic-system'],
    ['Is there a floodplain review?', '/comply-floodplain-management-requirements']
  ]){
    const result=await references({guidance:{},zoningCode:'CMUO'},question)
    assert.equal(result.status,'indexed')
    assert.ok(result.rows.slice(0,10).some(row=>new URL(row.url).pathname===path),question)
  }
})
