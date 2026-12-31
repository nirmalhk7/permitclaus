import test from 'node:test'
import assert from 'node:assert/strict'
import { pathway, savePathway } from './pathway.mjs'
import { renderPacket } from './packet.mjs'
import { recordPacket, revisionStatus } from './history.mjs'

const day = '2026-12-31'
const parcel = {verified:true,geometry:true,blockLot:'9999001',block:'9999',lot:'001',zoning:'RH-1',address:'Synthetic'}
const project = {id:'local',revision:3,parcel,goal:{existingUse:'home',intendedUse:'same',area:160,priority:'yard'},
  options:{choice:{revision:3,option:'addition',reason:'private'},estimates:{additionFootprint:210}}}
const input = {route:'prj',contact:day,items:['drawings','application'],version:0}
const packet = p => renderPacket(p,{createdAt:day})

test('records preparation separately from unresolved city evidence and exports only this revision',()=>{
  const saved = savePathway(project,input,day)
  assert.match(packet(saved),/Small Residential Project Application/)
  assert.match(packet(saved),/2 of .* gathered/)
  assert.match(packet(saved),/Load parcel evidence/)
  assert.doesNotMatch(packet(saved),/private/)
  assert.throws(()=>savePathway(saved,input,day),/changed/)
  assert.doesNotMatch(packet({...saved,revision:4}),/Small Residential Project Application/)
  assert.doesNotMatch(renderPacket(saved,{createdAt:day,currentParcel:{...parcel,zoning:'P'}}),/Small Residential Project Application/)
})

test('requires a dated response and separates intake from concurrent review',()=>{
  assert.throws(()=>savePathway(project,{...input,contact:'2027-01-01'},day))
  const concurrent = savePathway(project,{...input,route:'concurrent'},day)
  assert.doesNotMatch(packet(concurrent),/Small Residential Project Application/)
  assert.match(packet(concurrent),/1 of .* gathered/)
  assert.match(packet(concurrent),/Form 3/)
  assert.match(packet(concurrent),/Form 8/)
  assert.match(packet(concurrent),/concurrent/i)
  assert.match(packet(project),/Route unknown/)
})

test('keeps contradictory evidence and outdated guidance visible',()=>{
  const report = {parcelId:parcel.blockLot,sources:{},questions:[{open:true,text:'Check split zoning.'}]}
  const saved = savePathway(project,input,day)
  assert.match(pathway(saved,report,day).warnings.join(' '),/Check split zoning/)
  for(const when of ['2026-12-30','2027-08-01']) {
    assert.match(pathway(saved,null,when).warnings.join(' '),/Recheck/)
  }
})

test('replacing a Planning response keeps earlier history and reopens route documents',()=>{
  const requested = {...input,items:[...input.items,'dbi-prj']}
  const earlier = recordPacket(savePathway(project,requested,day),day)
  assert.deepEqual(earlier.paperwork.items,requested.items)
  const revised = savePathway(earlier,{...requested,route:'split',version:1},day)
  assert.deepEqual(revised.paperwork.items,['drawings'])
  assert.equal(revisionStatus(revised,3).packet,'Superseded')
  assert.deepEqual(revised.checklists.map(row=>row.route),['prj','split'])
  assert.match(packet(revised),/electronic DBI submission/)
  assert.doesNotMatch(packet(revised),/Small Residential Project Application/)
  const conflict = savePathway(revised,{...input,route:'other',version:2},day)
  assert.match(packet(conflict),/Obtain written clarification/)
  assert.doesNotMatch(packet(conflict),/electronic DBI submission/)
})

test('gathering everything does not resolve an unknown conversion or transfer between parcels',()=>{
  const conversion = {...project,options:{choice:{revision:3,option:'conversion',reason:'private'}}}
  const items = pathway(conversion,null,day).items.map(row=>row.id)
  const saved = savePathway(conversion,{route:'unknown',items,version:0},day)
  const doc = packet(saved)
  assert.match(doc,/3 of 3 gathered/)
  assert.match(doc,/Route unknown/)
  assert.match(doc,/Verify lawful garage use/)
  assert.match(doc,/approval remain unconfirmed/)
  assert.equal(pathway(saved,null,day,{...parcel,blockLot:'8888002'}),null)
  assert.equal(pathway({...saved,conditions:{facts:{buildings:{value:'multiple'}}}},null,day),null)
  assert.equal(pathway({...saved,parcelEvidencePending:true},null,day),null)
})
