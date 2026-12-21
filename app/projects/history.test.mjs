import assert from 'node:assert/strict'
import test from 'node:test'
import { appendRevision, recordPacket, recordScenarioReview, revisionStatus } from './history.mjs'
import { anonymousRows, pilotSummary } from './pilot.mjs'

const date = '2026-12-21T00:00:00.000Z'
const start = {
  id:'a', parcel:{easId:'301024',blockLot:'1361038'}, revision:1, goal:{area:200}, options:{choice:{option:'conversion',revision:1}},
  conditions:{facts:{garageNet:{value:210}}}, evidence:{rule:{version:'2026-1'}},
}

test('garage change reopens conversion and supersedes packets without touching addition evidence', () => {
  const initial = appendRevision(null,start,date)
  const packet = recordPacket(recordScenarioReview(initial,{role:'Architect',date:'2026-12-21',next:'Recheck the measured plan'},date),date)
  const next = appendRevision(packet,{...packet,revision:2,conditions:{facts:{garageNet:{value:180}}}},date)
  assert.deepEqual(next.history[1].affected,['Garage conversion','Client choice'])
  assert.equal(next.history[1].changes[0].before,210)
  assert.equal(next.history[1].changes[0].after,180)
  assert.equal(revisionStatus(next,1).packet,'Superseded')
  assert.equal(next.scenarioReview,null)
  assert.throws(() => appendRevision(packet,{...next,id:'b'},date),/project/)
})

test('changed effective rule reopens the dependent decision and preserves the old source', () => {
  const before = appendRevision(null,start,date)
  const after = appendRevision(before,{...before,revision:2,evidence:{rule:{version:'2026-2'}}},date)
  assert.deepEqual(new Set(after.history[1].affected),new Set(['Regulatory findings','Client choice']))
  assert.equal(after.history[0].snapshot.rule.version,'2026-1')
})

test('counts distinct manually confirmed jobs and exports no identifiers, references or raw notes', () => {
  const logs = [
    {firm:'FirmABC',job:'free',baseline:30,actual:20,reviewer:10,confirmed:false},
    {firm:'FirmABC',job:'First',baseline:50,actual:20,reviewer:8,confirmed:true,reference:'RefA',note:'12 Main Street'},
    {firm:'FirmABC',job:'First',baseline:55,actual:28,reviewer:7,confirmed:true,reference:'RefA'},
    {firm:'FirmABC',job:'Repeat',baseline:null,actual:30,reviewer:6,confirmed:true,reference:'RefB'},
    {firm:'FirmDEF',job:'Paid',baseline:60,actual:40,reviewer:5,confirmed:true,reference:'RefC'},
    {firm:'FirmDEF',job:'Other',baseline:null,actual:null,reviewer:null,confirmed:true,reference:''},
  ]
  const summary = pilotSummary(logs)
  assert.equal(summary.payingFirms,2)
  assert.equal(summary.paidOrders,3)
  assert.equal(summary.repeatOrders,1)
  assert.equal(summary.missingPairs,2)
  assert.doesNotMatch(JSON.stringify(anonymousRows(logs)),/FirmABC|Repeat|Main Street|RefA/)
})

test('same garage area with a new source and confidence has readable before and after evidence', () => {
  const conditions = {facts:{garageNet:{value:210, source:'owner', confidence:'reported', date:'2026-12-19'}}}
  const before = appendRevision(null,{...start,conditions},date)
  const next = appendRevision(before,{...before,revision:2,conditions:{facts:{garageNet:{
    value:210, source:'site', confidence:'measured', date:'2026-12-20',
  }}}},date)
  const evidence = next.history[1].changes.find(change => change.label === 'Garage net usable area (ft²) evidence')
  assert.match(evidence.before, /Owner report.*2026-12-19.*Reported/)
  assert.match(evidence.after, /Site measurement.*2026-12-20.*Measured/)
  assert.equal(next.history[1].changes.some(change => change.label === 'Garage net usable area (ft²)'), false)
})
