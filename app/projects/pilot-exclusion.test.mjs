import assert from 'node:assert/strict'
import test from 'node:test'
import { reconcileParcelScope, updateProject } from './brief.mjs'
import { currentEvidence, evidenceRevision, saveEvidence } from './evidence.mjs'
import { appendRevision, recordPacket, recordScenarioReview, revisionStatus } from './history.mjs'
import { saveOptions } from './options.mjs'
import { renderPacket } from './packet.mjs'
import { savedProjectScope } from './parcel-scope.mjs'

const date = '2026-12-22T12:00:00Z'
const parcel = {address:'100 Synthetic Survey Way',blockLot:'9999001',easId:'990000001',
  block:'9999',lot:'001',geometry:true,verified:true,zoning:'RH-1'}
const suburban = {...parcel,zoning:'RH-2'}
const project = {id:'fixture',revision:4,parcel,goal:{existingUse:'home',intendedUse:'same',area:200,priority:'parking'}}

function observed(zoning) {
  const record = {datasetOrSection:'Synthetic district fixture',status:'matched',values:[zoning],sourceDate:'2026-12-20'}
  return {parcel:{...record,scope:'parcel boundary'},zoning:{...record,scope:'parcel intersection'}}
}

const mutate = (saved, fn) => updateProject({projects:[saved]},saved,fn).projects[0]
const refresh = (saved, sources) => mutate(saved,current =>
  saveEvidence(current,{revision:evidenceRevision(current),parcelId:parcel.blockLot,sources},date))
const compare = saved => mutate(saved,current => saveOptions(current,{
  selected:'addition',reason:'Private fictional proposal',additionFootprint:170,additionNet:150,
},'2026-12-22'))
const packet = (saved, evidence = currentEvidence(saved,date)) => renderPacket(saved,{createdAt:date,evidence})
const review = saved => recordScenarioReview(saved,{role:'Architect',date:'2026-12-22',next:'Private confirmation'},date)
const scope = saved => savedProjectScope(saved,saved.parcel,currentEvidence(saved,date))

function confirmedOutside() {
  const prior = recordPacket(review(compare(appendRevision(null,project,date))),date)
  const adopted = mutate(prior,current => reconcileParcelScope(current,suburban))
  return {prior,confirmed:refresh(adopted,observed('RH-2'))}
}

for (const status of ['timeout','no-matches','unavailable']) {
  test('retains affirmed exclusion after an inconclusive '+status+' refresh', () => {
    const {prior,confirmed} = confirmedOutside()
    assert.equal(scope(confirmed),'outside')
    const result = refresh(confirmed,{parcel:{status,values:[]},zoning:{status,values:[]}})
    const reopened = JSON.parse(JSON.stringify(result))
    const failedReport = currentEvidence(reopened,date)
    assert.equal(failedReport.sources.zoning.status,status)
    assert.equal(failedReport.pilot,'review-required')
    assert.equal(scope(reopened),'outside')
    assert.doesNotMatch(packet(reopened),/Candidate options|Preferred path|Private fictional/)
    assert.throws(() => review(compare(reopened)),/Confirm the parcel scope/)
    assert.equal(revisionStatus(reopened,prior.revision).packet,'Superseded')
    assert.equal(revisionStatus(reopened,prior.revision).review.next,'Private confirmation')
    assert.equal(scope(refresh(reopened,observed('RH-2'))),'outside')
  })
}

test('requires affirmative eligibility evidence for the reconciled parcel before lifting a prior exclusion', () => {
  const {confirmed} = confirmedOutside()
  const contradictory = refresh(confirmed,observed('RH-1'))
  assert.equal(scope(contradictory),'outside')
  const adopted = mutate(contradictory,current => reconcileParcelScope(current,parcel))
  assert.equal(scope(adopted),'parcel-evidence')
  const centroid = observed('RH-1')
  centroid.zoning.scope = 'centroid'
  assert.equal(scope(refresh(adopted,centroid)),'parcel-evidence')
  const restored = refresh(adopted,observed('RH-1'))
  assert.equal(scope(restored),'pilot')
  assert.match(packet(restored),/Candidate options/)
  assert.match(packet(restored),/Professional scenario review pending/)
  assert.match(packet(restored),/Preferred path<\/strong> Undecided/)
})

test('keeps previously unknown evidence behavior and reads a known exclusion in the older record format', () => {
  const failures = {parcel:{status:'timeout',values:[]},zoning:{status:'unavailable',values:[]}}
  assert.equal(scope(refresh(project,failures)),'pilot')
  const {confirmed} = confirmedOutside()
  const old = structuredClone(confirmed)
  delete old.pilotExclusion
  assert.equal(scope(refresh(old,failures)),'outside')
  const oldFailed = {...old,revision:old.revision+1,evidence:{
    ...refresh(old,failures).evidence,previous:old.evidence,
  }}
  assert.equal(scope(oldFailed),'outside')
  const repeated = {...oldFailed,evidence:{...oldFailed.evidence,previous:null}}
  assert.equal(scope(repeated),'outside')
})

test('keeps the affirmed exclusion tied to an existing revision after an identical refresh', () => {
  const {confirmed} = confirmedOutside()
  const repeated = refresh(confirmed,observed('RH-2'))
  assert.equal(repeated.revision,confirmed.revision)
  assert.equal(repeated.pilotExclusion.revision,repeated.evidence.revision)
  assert.equal(revisionStatus(repeated,repeated.revision).packet,null)
})

test('walks retained legacy reports to the last affirmative result across consecutive failures', () => {
  const prior = refresh(project,observed('RH-2'))
  const record = refresh(prior,{parcel:{status:'timeout',values:[]}}).evidence
  const legacy = previous => ({...prior,revision:8,pilotExclusion:undefined,
    evidence:{...record,revision:'fixture-8',previous:{...record,revision:'fixture-7',previous}}})
  assert.equal(scope(legacy(prior.evidence)),'outside')
  const restored = refresh(prior,observed('RH-1'))
  assert.equal(scope(legacy({...restored.evidence,previous:prior.evidence})),'pilot')
})

test('retains an older referral when repeated failures left it only in project history', () => {
  const fail = (saved, status) => refresh(saved,{parcel:{status,values:[]},zoning:{status,values:[]}})
  const compact = saved => {
    const legacy = JSON.parse(JSON.stringify(fail(fail(saved,'timeout'),'unavailable')))
    delete legacy.pilotExclusion
    return legacy
  }
  const original = appendRevision(null,project,date)
  const outside = refresh(original,observed('RH-2'))
  const legacy = compact(outside)
  assert.equal(legacy.evidence.previous.pilot,'review-required')
  assert.equal(legacy.evidence.previous.previous,null)
  assert.equal(scope(legacy),'outside')
  assert.doesNotMatch(packet(legacy),/Candidate options/)
  assert.equal(scope(compact(refresh(outside,observed('RH-1')))),'pilot')
  assert.equal(scope(compact(original)),'pilot')
  assert.equal(scope(refresh(legacy,observed('RH-1'))),'pilot')
})
