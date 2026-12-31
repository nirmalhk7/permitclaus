import assert from 'node:assert/strict'
import test from 'node:test'
import { reconcileParcelScope, saveBrief, updateProject } from './brief.mjs'
import { currentEvidence, evidenceRevision, saveEvidence } from './evidence.mjs'
import { appendRevision, recordScenarioReview, revisionStatus } from './history.mjs'
import { savedProjectScope } from './parcel-scope.mjs'
import { renderPacket } from './packet.mjs'

const date = '2026-12-22T12:00:00Z'
const parcel = {address:'100 Synthetic Survey Way',blockLot:'9999001',easId:'990000001',
  block:'9999',lot:'001',geometry:true,verified:true,zoning:'RH-1'}
const goal = {existingUse:'home',intendedUse:'same',area:200,priority:'parking'}
const evidence = {parcelId:parcel.blockLot,pilot:'residential-pilot',questions:[],sources:{
  zoning:{status:'matched',scope:'parcel intersection',values:['RH-1'],datasetOrSection:'Synthetic map',
    url:'https://data.sf.gov/d/3i4a-hu95',references:[{label:'RH-1',section:'209.1',
      url:'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-19790'}]},
}}

function storedParcel(saved) {
  return {id:'fixture',number:1,revision:4,parcel:saved,goal,
    options:{estimates:{conversionNet:130,additionFootprint:170,additionNet:150},
      choice:{option:'addition',reason:'PRIVATE CHOICE',revision:4}},
    scenarioReview:{role:'Architect',date:'2026-12-22',next:'PRIVATE CONFIRMATION',revision:4},
    packets:[{revision:4,at:date}]}
}

test('adopts current scope only in a new revision and waits for refreshed evidence', () => {
  const original = {...storedParcel(parcel),evidence:{...evidence,revision:'fixture-4',dispositions:[],
    sources:{...evidence.sources,rule:{status:'matched',datasetOrSection:'§ 134',
      url:'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-18322',
      effectiveVersion:{version:'Prior fixture',effectiveDate:'2026-01-01'}}}}}
  const started = appendRevision(null,original,date)
  delete started.history[0].snapshot.parcel
  const observed = {...parcel,zoning:'RH-2'}
  const reconciled = updateProject({projects:[started]},started,previous => reconcileParcelScope(previous,observed)).projects[0]
  assert.equal(reconciled.revision,5)
  assert.equal(reconciled.parcel.zoning,'RH-2')
  assert.equal(reconciled.history[0].snapshot.parcel.zoning,'RH-1')
  assert.equal(Object.hasOwn(started.history[0].snapshot,'parcel'),false)
  assert.deepEqual(reconciled.evidence,original.evidence)
  assert.equal(reconciled.scenarioReview,null)
  assert.equal(revisionStatus(reconciled,4).packet,'Superseded')
  assert.equal(currentEvidence(reconciled,date),null)
  assert.doesNotMatch(renderPacket(reconciled,{createdAt:date,currentParcel:observed}),/Candidate options|Preferred path|Reviewed rear-yard depth/)
  const scopeSources = district => ({
    parcel:{...evidence.sources.zoning,scope:'parcel boundary',values:[district],sourceDate:'2026-12-20',references:[]},
    zoning:{...evidence.sources.zoning,values:[district],sourceDate:'2026-12-20',references:[]},
  })
  const refresh = sources => saveEvidence(reconciled,{parcelId:parcel.blockLot,revision:evidenceRevision(reconciled),sources},date)
  const confirmed = scopeSources('RH-2')
  for (const sources of [
    scopeSources('RH-1'),
    {parcel:{status:'unavailable'},zoning:{status:'timeout'}},
    {...confirmed,zoning:{...confirmed.zoning,scope:'centroid'}},
    {...confirmed,zoning:{...confirmed.zoning,sourceDate:'2027-01-01'}},
  ]) {
    const unresolved = refresh(sources)
    assert.equal(unresolved.parcelEvidencePending,true)
    assert.equal(savedProjectScope(unresolved,observed),'parcel-evidence')
    assert.doesNotMatch(renderPacket(unresolved,{createdAt:date,currentParcel:observed}),/Candidate options|Professional scenario review recorded on/)
  }
  const refreshed = refresh(confirmed)
  assert.equal(refreshed.parcelEvidencePending,false)
  assert.equal(refreshed.parcel.zoning,'RH-2')
  assert.equal(savedProjectScope(refreshed,observed,currentEvidence(refreshed,date)),'outside')
  assert.doesNotMatch(renderPacket(refreshed,{createdAt:date,currentParcel:observed,evidence:currentEvidence(refreshed,date)}),/Candidate options/)
  assert.equal(currentEvidence(refreshed,date).sources.rule,undefined)
  assert.equal(refreshed.evidence.previous.sources.rule.effectiveVersion.version,'Prior fixture')
  assert.throws(() => reconcileParcelScope(started,{...observed,blockLot:'9999002'}),/verified record for this parcel/)
})

test('requires an in-scope parcel before recording a current scenario review', () => {
  const review = {role:'Architect',date:'2026-12-22',next:'Check the proposal'}
  const saved = storedParcel(parcel)
  assert.throws(() => recordScenarioReview(saved,review,date,{...parcel,zoning:'P'}),/Confirm the parcel scope/)
  assert.throws(() => recordScenarioReview({...saved,parcelEvidencePending:true},review,date),/Confirm the parcel scope/)
  assert.throws(() => recordScenarioReview({...saved,evidence:{...evidence,pilot:'outside-pilot'}},review,date),/Confirm the parcel scope/)
  assert.equal(recordScenarioReview(saved,review,date).scenarioReview.revision,4)
})

test('restores the preliminary comparison after fresh matching evidence confirms an adopted residential scope', () => {
  const outside = storedParcel({...parcel,zoning:'P'})
  const reconciled = reconcileParcelScope(outside,parcel)
  const source = {status:'matched',values:['RH-1'],sourceDate:'2026-12-20'}
  const sources = {parcel:{...source,scope:'parcel boundary'},zoning:{...source,scope:'parcel intersection'}}
  const refreshed = saveEvidence(reconciled,{parcelId:parcel.blockLot,revision:evidenceRevision(reconciled),sources},date)
  const report = currentEvidence(refreshed,date)
  assert.equal(savedProjectScope(refreshed,parcel,report),'pilot')
  const packet = renderPacket(refreshed,{createdAt:date,evidence:report,currentParcel:parcel})
  assert.match(packet,/Candidate options/)
  assert.match(packet,/Preferred path<\/strong> Undecided/)
  assert.match(packet,/Professional scenario review pending/)
})

for (const [name, saved, current, expected] of [
  ['residential to public',{},{zoning:'P'},'reconcile'],
  ['public to residential',{zoning:'P'},{},'reconcile'],
  ['different residential district',{},{zoning:'RH-2'},'reconcile'],
  ['mapped boundary to point',{},{geometry:false},'reconcile'],
  ['known to unknown zoning',{},{zoning:null},'reconcile'],
  ['unchanged parcel',{},{},'pilot'],
  ['legacy missing optional verification and display fields',{verified:undefined,block:undefined,lot:undefined},{},'pilot'],
  ['same scope and newer display address',{},{address:'100 Synthetic Survey Way Unit A'},'pilot'],
  ['unchanged unknown zoning',{zoning:undefined},{zoning:null},'referral'],
]) {
  test('uses one saved and current parcel scope for '+name, () => {
    const before = storedParcel({...parcel,...saved})
    const live = {...parcel,...current}
    const edited = saveBrief({projects:[before]}, {...before,parcel:live}, {...goal,notes:'PRIVATE EDIT'}).projects[0]
    for (const project of [before,JSON.parse(JSON.stringify(edited))]) {
      const output = renderPacket(project,{createdAt:date,evidence,currentParcel:live})
      assert.equal(output.includes('Candidate options'),expected === 'pilot')
      assert.equal(output.includes('Reconcile the parcel scope'),expected === 'reconcile')
      if (expected !== 'referral') {
        assert.equal(output.includes('Professional scenario review recorded on'),expected === 'pilot' && project.revision === 4)
      }
      assert.equal(output.includes('Mapped zoning citation for review'),expected === 'pilot')
      assert.doesNotMatch(output,/PRIVATE/)
    }
    assert.deepEqual(edited.parcel,before.parcel)
  })
}
