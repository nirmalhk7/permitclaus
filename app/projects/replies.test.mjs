import test from 'node:test'
import assert from 'node:assert/strict'
import { saveReply, replyLog } from './replies.mjs'
import { savePathway, pathway } from './pathway.mjs'
import { renderPacket, packetContext } from './packet.mjs'
import { attachFiling, saveFilings } from './filings.mjs'

const day = '2026-12-31'
const parcel = {block:'9999',lot:'001',blockLot:'9999001',verified:true,geometry:true,zoning:'RH-1'}
const project = {parcel,id:'brief',revision:5,goal:{existingUse:'home',intendedUse:'same',area:220,priority:'yard'},
  options:{choice:{option:'conversion',revision:5,reason:'private'}}}
const log = p=>replyLog(p,pathway(p,null,day),day)
const doc = p=>renderPacket(p,{createdAt:day})
const input = {agency:'DBI',channel:'Phone',date:day,status:'follow',note:'PRIVATE conversation',summary:'Request <section> for headroom',share:false}
const record = (p,topic,values={})=>saveReply(p,{...input,...values,key:topic.key,version:log(p).version},day)

test('all materials gathered leaves the separate agency questions open and never shares the private note',()=>{
  const plan = pathway(project,null,day)
  const topic = log(project).topics.find(t=>t.label.includes('headroom'))
  const privateReply = record(project,topic)
  const saved = savePathway(privateReply,{route:'unknown',items:plan.items.map(i=>i.id),version:0},day)
  assert.equal(log(saved).current.length,1)
  assert.match(doc(saved),/3 of 3 gathered/)
  assert.match(doc(saved),/Follow-up needed/)
  assert.doesNotMatch(doc(saved),/PRIVATE conversation|Request &lt;section/)
  const shared = record(saved,topic,{share:true})
  assert.match(doc(shared),/Request &lt;section&gt; for headroom/)
  assert.doesNotMatch(doc(shared),/PRIVATE conversation/)
  assert.doesNotMatch(pathway(shared,null,day).inquiry,/Request <section>/)
  assert.notEqual(packetContext(saved,parcel,null,day),packetContext(shared,parcel,null,day))
  const revised = {...shared,revision:6,options:{choice:{option:'conversion',revision:6}}}
  assert.equal(log(revised).current.length,0)
  assert.equal(log({...shared,parcel:{...parcel,blockLot:'9999002',lot:'002'}}).current.length,0)
  assert.equal(revised.replies.length,2)
})

test('an attachment correction reopens only its reply and reattachment cannot restore it',()=>{
  const row = {record_id:'R100',permit_number:'F51',block:'9999',lot:'001',data_as_of:'2026-10-01'}
  const attached = attachFiling(saveFilings(project,[row],0,day),'R100','use',1)
  const topic = log(attached).topics.find(t=>t.label.includes('R100'))
  const one = record(attached,topic,{share:true})
  const both = record(one,log(one).topics[0],{agency:'Planning'})
  assert.equal(log(both).current.length,2)
  const changed = saveFilings(both,[{...row,status:'cancelled'}],2,day)
  assert.equal(log(changed).current.length,1)
  assert.doesNotMatch(doc(changed),/Request &lt;section/)
  assert.equal(log(attachFiling(changed,'R100','use',3)).current.length,1)
  assert.throws(()=>record(changed,topic))
})

test('rejects stale forms, future replies and accidental publication',()=>{
  const topic = log(project).topics[0]
  for (const bad of [{date:'2027-01-01'},{share:true,summary:' '},{version:2},{channel:'unknown'}]) {
    assert.throws(()=>saveReply(project,{...input,key:topic.key,version:0,...bad},day))
  }
})

test('Planning and DBI can disagree, sharing can be withdrawn, and a changed route reopens questions',()=>{
  const topic = log(project).topics.find(t=>t.label.includes('parking'))
  const one = record(project,topic,{share:true})
  const both = record(one,topic,{agency:'Planning',status:'conflict'})
  assert.equal(log(both).current.length,2)
  assert.match(doc(both),/Conflicting advice/)
  const withheld = record(both,topic,{status:'recorded'})
  assert.equal(log(withheld).current.length,2)
  assert.equal(withheld.replies.length,3)
  assert.doesNotMatch(doc(withheld),/Request &lt;section|PRIVATE conversation/)
  const routed = savePathway(withheld,{route:'prj',items:[],contact:day,version:0},day)
  assert.equal(log(routed).current.length,0)
  const reset = savePathway(routed,{route:'unknown',items:[],version:1},day)
  assert.equal(log(reset).current.length,0)
  assert.throws(()=>record(reset,topic))
})
