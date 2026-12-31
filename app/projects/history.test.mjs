import assert from 'node:assert/strict'
import test from 'node:test'
import { appendRevision, recordPacket, recordScenarioReview, revisionStatus } from './history.mjs'
import { anonymousRows, pilotSummary } from './pilot.mjs'
import { saveOptions } from './options.mjs'

const date = '2026-12-21T00:00:00.000Z'
const start = {
  id:'a', parcel:{easId:'301024',blockLot:'1361038',geometry:true,zoning:'RH-1'}, revision:1,
  goal:{area:200,existingUse:'home',intendedUse:'same'}, options:{choice:{option:'conversion',revision:1}},
  conditions:{facts:{garageNet:{value:210}}}, evidence:{rule:{version:'2026-1'}},
}

test('retains a known choice reason in its original revision across a switch from older history', () => {
  const conversion = {...start,options:{choice:{option:'conversion',reason:'Private conversion rationale',revision:1}}}
  const saved = appendRevision(null,conversion,date)
  delete saved.history[0].snapshot.choiceReason
  const edited = appendRevision(saved,{...saved,revision:2,goal:{...saved.goal,notes:'Unrelated brief edit'}},date)
  const updated = saveOptions(edited,{selected:'addition',reason:'Private addition rationale'},'2026-12-21')
  const switched = JSON.parse(JSON.stringify(appendRevision(edited,updated,date)))
  assert.equal(switched.history[0].snapshot.choice,'conversion')
  assert.equal(switched.history[0].snapshot.choiceReason,'Private conversion rationale')
  assert.equal(switched.history[1].snapshot.choiceReason,null)
  assert.equal(switched.history[2].snapshot.choiceReason,'Private addition rationale')
  assert.equal(switched.options.choice.reason,'Private addition rationale')
  assert.equal(Object.hasOwn(saved.history[0].snapshot,'choiceReason'),false)
})

test('tracks each plan reference independently of addition net gain', () => {
  const estimates = {additionPlanReference:'A1 rev A',additionNet:123}
  const first = appendRevision(null,{...start,options:{estimates},rearYard:{planReference:'A1 rev A'}},date)
  const model = appendRevision(first,{...first,revision:2,rearYard:{planReference:'A1 rev B'}},date)
  const estimate = appendRevision(model,{...model,revision:3,options:{estimates:{...estimates,additionPlanReference:'A1 rev B'}}},date)
  for (const [entry,label] of [[model.history[1],'Modeled addition plan'],[estimate.history[2],'Estimated addition plan']]) {
    assert.deepEqual(entry.changes,[{label,before:'A1 rev A',after:'A1 rev B'}])
    assert.deepEqual(entry.affected,['Rear addition','Client choice'])
    assert.equal(entry.snapshot.estimates.additionNet,123)
  }
  assert.equal(first.history[0].snapshot.yard.planReference,'A1 rev A')
  assert.equal(model.history[1].snapshot.yard.planReference,'A1 rev B')
})

test('keeps older snapshots without a modeled plan reference intact', () => {
  const current = {...start,options:{estimates:{additionPlanReference:'A1 rev A',additionNet:123}},
    rearYard:{planReference:'A1 rev A'}}
  const oldEntry = appendRevision(null,current,date).history[0]
  delete oldEntry.snapshot.yard.planReference
  const saved = {...current,history:[oldEntry]}
  const originalHistory = structuredClone(saved.history)
  const next = appendRevision(saved,{...saved,revision:2,rearYard:{planReference:'A1 rev B'}},date)

  assert.deepEqual(next.history.slice(0,1),originalHistory)
  assert.deepEqual(saved.history,originalHistory)
  assert.deepEqual(next.history[1].changes,[{label:'Modeled addition plan',before:'A1 rev A',after:'A1 rev B'}])
  assert.equal(next.history[1].snapshot.yard.planReference,'A1 rev B')
})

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
