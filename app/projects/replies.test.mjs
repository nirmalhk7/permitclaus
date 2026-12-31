import test from 'node:test'
import assert from 'node:assert/strict'
import { saveReply, replyLog } from './replies.mjs'
import { currentEvidence, evidenceRevision, saveEvidence } from './evidence.mjs'
import { savePathway, pathway } from './pathway.mjs'
import { renderPacket, packetContext } from './packet.mjs'
import { recordPacket, revisionStatus } from './history.mjs'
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

test('agency reply validation uses the same instant as the evidence question',()=>{
  const dated = {...project,evidence:{parcelId:parcel.blockLot,revision:'brief-5',sources:{
    height:{status:'matched',scope:'parcel intersection',values:['40-X'],sourceDate:'2026-12-19T12:00:00.000Z'},
  }}}
  const threshold = Date.parse('2027-06-17T12:00:00.000Z')
  const at = delta=>new Date(threshold+delta).toISOString()
  const responseDay = '2027-06-17'
  const topicAt = asOf=>replyLog(dated,pathway(dated,currentEvidence(dated,asOf),responseDay),responseDay)
    .topics.find(t=>t.label.includes('Has the height and bulk districts changed'))
  assert.equal(topicAt(at(-1)),undefined)
  assert.equal(topicAt(at(0)),undefined)
  const topic = topicAt(at(1))
  assert.ok(topic)
  const proposed = {...input,key:topic.key,date:responseDay,version:0}
  assert.throws(()=>saveReply(dated,proposed,at(0)),/question or response changed/)
  const saved = saveReply(dated,proposed,at(1))
  assert.equal(saved.replies[0].date,responseDay)
  assert.throws(()=>saveReply(dated,{...proposed,date:'2027-06-18'},at(1)),/response date/)
  const revised = {...dated,revision:6,options:{choice:{option:'conversion',revision:6}}}
  assert.throws(()=>saveReply(revised,proposed,at(1)),/question or response changed/)
})

test('same-day source corrections retire replies even if the publication timestamp returns',()=>{
  const asOf = '2027-06-18T15:00:00.000Z'
  const source = {status:'matched',scope:'parcel intersection',values:['40-X'],sourceDate:'2026-12-19T12:00:00.000Z',
    retrievedAt:'2026-12-22T12:00:00.000Z',url:'https://data.sf.gov/d/acdm-wktn'}
  const refresh = (p,height,special = {...source,status:'no-matches',values:[]})=>
    saveEvidence(p,{parcelId:parcel.blockLot,revision:evidenceRevision(p),sources:{height,special}},asOf)
  const initial = refresh(project,source)
  initial.options = {choice:{option:'conversion',revision:initial.revision}}
  const report = p=>currentEvidence(p,asOf)
  const when = asOf.slice(0,10)
  const view = p=>replyLog(p,pathway(p,report(p),when),when)
  const save = (p,key,summary)=>saveReply(p,{...input,key,summary,share:true,version:view(p).version},asOf)
  const topic = view(initial).topics.find(t=>t.label.includes('Has the height and bulk districts changed'))
  const shared = save(save(initial,topic.key,'Verify old map sheet'),view(initial).topics[0].key,'Check the proposed scope')
  const context = p=>packetContext(p,parcel,report(p),asOf)
  assert.equal(context(refresh(shared,source)),context(shared))
  const unrelated = refresh(shared,source,{...report(shared).sources.special,sourceDate:'2026-12-19T14:00:00.000Z'})
  assert.deepEqual(view(unrelated).current.map(r=>r.summary),['Verify old map sheet','Check the proposed scope'])
  assert.ok(view(unrelated).topics.some(t=>t.key === topic.key))
  const downloaded = recordPacket(shared,asOf,context(shared))
  const changed = refresh(downloaded,{...source,sourceDate:'2026-12-19T14:00:00.000Z'})
  assert.equal(changed.revision,shared.revision)
  assert.ok(view(changed).topics.some(t=>t.label === topic.label))
  assert.deepEqual(view(changed).current.map(r=>r.summary),['Check the proposed scope'])
  assert.equal(changed.replies.length,2)
  assert.equal(revisionStatus(changed,changed.revision,context(changed)).packet,'Recheck needed for')
  const packet = renderPacket(changed,{createdAt:asOf,evidence:report(changed)})
  assert.doesNotMatch(packet,/Verify old map sheet/)
  assert.match(packet,/Check the proposed scope/)
  const restored = JSON.parse(JSON.stringify(refresh(changed,source)))
  const current = view(restored).topics.find(t=>t.label === topic.label)
  const stale = {...input,key:topic.key,version:view(shared).version}
  assert.throws(()=>saveReply(restored,stale,asOf),/question or response changed/)
  assert.equal(restored.replies.length,2)
  const restoredPacket = renderPacket(restored,{createdAt:asOf,evidence:report(restored)})
  assert.doesNotMatch(restoredPacket,/Verify old map sheet/)
  assert.match(restoredPacket,/Check the proposed scope/)
  assert.equal(revisionStatus(restored,restored.revision,context(restored)).packet,'Recheck needed for')
  assert.equal(context(refresh(restored,source)),context(restored))
  assert.match(renderPacket(save(restored,current.key,'Check the restored map'),
    {createdAt:asOf,evidence:report(restored)}),/Check the restored map/)
})

test('backdated replies stay historical and same-date updates use save order',()=>{
  const topic = log(project).topics[0]
  const newer = record(project,topic,{status:'conflict'})
  const older = record(newer,topic,{date:'2026-12-20',status:'recorded',share:true})
  assert.equal(log(older).current[0].number,1)
  assert.equal(older.replies.length,2)
  assert.match(doc(older),/Conflicting advice/)
  assert.doesNotMatch(doc(older),/Request &lt;section|PRIVATE conversation/)
  const correction = record(older,topic,{status:'follow'})
  assert.equal(log(correction).current[0].number,3)
})
