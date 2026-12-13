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
