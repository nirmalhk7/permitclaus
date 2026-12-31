import assert from 'node:assert/strict'
import test from 'node:test'
import { updateProject } from './brief.mjs'
import { currentEvidence, evidenceRevision, saveDisposition, saveEvidence, saveYardRule } from './evidence.mjs'
import { saveOptions } from './options.mjs'
import { renderPacket } from './packet.mjs'

const now = '2026-12-22T12:00:00.000Z'
const record = values => ({
  url:'https://example.test/fixture',datasetOrSection:'Synthetic map',status:'matched',scope:'parcel intersection',
  sourceDate:'2026-12-20',values,
})
const sources = {parcel:record(['RH-1']),zoning:record(['RH-1']),height:record(['40-X']),
  special:record(['Synthetic overlay']),rule:{...record([]),status:'unavailable'}}
const parcel = {blockLot:'9999001',easId:'990000001',address:'100 Synthetic Survey Way',block:'9999',lot:'001',
  geometry:true,zoning:'RH-1'}
const yard = {additionLeft:12,additionWidth:180,additionDepth:120,planReference:'A1 rev A',rule:{}}
const project = {id:'fixture',revision:3,parcel,rearYard:yard,
  goal:{existingUse:'home',intendedUse:'same',area:200,priority:'parking'},
  options:{estimates:{additionPlanReference:'A1 rev A',additionFootprint:150,additionNet:130}}}
const overlay = report => report.questions.find(question => question.code === 'overlay-relevance')
const refresh = (saved, observations = sources) =>
  saveEvidence(saved,{parcelId:parcel.blockLot,revision:evidenceRevision(saved),sources:observations},now)
const edit = (saved, patch) => updateProject({projects:[saved]},saved,
  current => ({...current,...patch,revision:current.revision+1})).projects[0]

function review(saved, outcome = 'reviewed') {
  const question = overlay(currentEvidence(saved,now))
  return saveDisposition(saved,{evidenceKey:question.evidenceKey,outcome,reviewerRole:'Architect',
    rationale:'West plan only',reviewedAt:now,expiresAt:'2027-01-10'},now)
}

for (const [label, patch] of [
  ['modeled plan reference', {rearYard:{...yard,planReference:'A1 rev B'}}],
  ['eastward movement with unchanged area and label', {rearYard:{...yard,additionLeft:36}}],
  ['estimated plan reference', {options:{estimates:{...project.options.estimates,additionPlanReference:'A1 rev B'}}}],
  ['addition footprint', {options:{estimates:{...project.options.estimates,additionFootprint:200}}}],
]) {
  test('reopens and exports the overlay question after a change to '+label, () => {
    const reviewed = review(refresh(project))
    assert.equal(overlay(currentEvidence(reviewed,now)).open,false)
    const revised = JSON.parse(JSON.stringify(edit(reviewed,patch)))
    const report = currentEvidence(revised,now)
    const question = overlay(report)
    assert.equal(question.open,true)
    const packet = renderPacket(revised,{evidence:report,createdAt:now})
    assert.match(packet,/Which special-use districts apply to the proposed work/)
    assert.doesNotMatch(packet,/West plan only/)
    assert.equal(revised.evidence.dispositions[0].rationale,'West plan only')
    assert.equal(overlay(currentEvidence(refresh(revised),now)).open,true)
    assert.equal(overlay(currentEvidence(review(revised),now)).open,false)
  })
}

test('keeps matching dispositions through an unchanged evidence refresh and unrelated edit', () => {
  const reviewed = review(refresh(project))
  const unrelated = edit(reviewed,{goal:{...project.goal,notes:'Client travel dates changed'}})
  for (const saved of [reviewed,refresh(reviewed),unrelated,refresh(unrelated)]) {
    const report = currentEvidence(saved,now)
    assert.equal(overlay(report).open,false)
    assert.match(renderPacket(saved,{createdAt:now,evidence:report}),/West plan only/)
  }
})

test('reopens an overlay review when the saved choice changes between the same candidate options', () => {
  const initial = refresh(project)
  const choose = (saved, selected, reason = 'Synthetic preference') => updateProject({projects:[saved]},saved,
    current => saveOptions(current,{...project.options.estimates,conversionNet:125,selected,reason})).projects[0]
  const reviewed = review(choose(initial,'conversion'))
  assert.equal(overlay(currentEvidence(reviewed,now)).open,false)
  const note = edit(reviewed,{goal:{...project.goal,notes:'Client travel dates changed'}})
  assert.equal(overlay(currentEvidence(note,now)).open,false)
  const sameChoice = choose(note,'conversion','Updated synthetic reason')
  assert.equal(overlay(currentEvidence(sameChoice,now)).open,false)
  const switched = JSON.parse(JSON.stringify(choose(sameChoice,'addition')))
  const report = currentEvidence(switched,now)
  assert.equal(overlay(report).open,true)
  const packet = renderPacket(switched,{evidence:report,createdAt:now})
  assert.match(packet,/Preferred path<\/strong> One-story rear addition/)
  assert.match(packet,/Which special-use districts apply to the proposed work/)
  assert.doesNotMatch(packet,/West plan only/)
})

test('opens review for changed sources, expired dispositions and referrals', () => {
  const initial = refresh(project)
  const reviewed = review(initial)
  const changed = refresh(reviewed,{...sources,special:record(['Another synthetic overlay'])})
  assert.equal(overlay(currentEvidence(changed,now)).open,true)
  assert.equal(overlay(currentEvidence(reviewed,'2027-01-10T00:00:00.000Z')).open,true)
  assert.equal(overlay(currentEvidence(review(initial,'refer-to-planning'),now)).open,true)
})

test('does not revive an unbound disposition or a review from an earlier occurrence of the same plan', () => {
  const unbound = review(refresh(project))
  const legacyKey = JSON.stringify([parcel.blockLot,'special','overlay-relevance',sources.special.url,
    sources.special.datasetOrSection,'matched','parcel intersection','2026-12-20',null,sources.special.values,null])
  const legacy = {...unbound,evidence:{...unbound.evidence,dispositions:[{...unbound.evidence.dispositions[0],evidenceKey:legacyKey}]}}
  assert.equal(overlay(currentEvidence(legacy,now)).open,true)
  const edited = edit(unbound,{rearYard:{...yard,planReference:'A1 rev B'}})
  const restored = edit(edited,{rearYard:yard})
  assert.equal(overlay(currentEvidence(restored,now)).open,true)
  const stale = unbound.evidence.dispositions[0]
  assert.throws(() => saveDisposition(edited,stale,now),/Choose a reviewable question/)
})

test('also reopens a scope-specific ruling on a verified rule change', () => {
  const sourceUrl = 'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-18322'
  const observations = version => ({...sources,rule:{...record([]),url:sourceUrl,datasetOrSection:'§ 134',
    effectiveVersion:{version,effectiveDate:'2026-12-20'}}})
  const ruleQuestion = saved => currentEvidence(saved,now).questions.find(q => q.code === 'rule-version-changed')
  const initial = refresh(project,observations('fixture A'))
  const updated = saveYardRule(initial,{sourceUrl,sourceLabel:'§ 134',version:'fixture B',effectiveDate:'2026-12-20',
    controllingText:'Synthetic text',reviewer:'Architect',rationale:'Synthetic review'},now)
  const chosen = saveDisposition(updated,{evidenceKey:ruleQuestion(updated).evidenceKey,outcome:'reviewed',
    reviewerRole:'Architect',rationale:'Fixture A plan only',reviewedAt:now,expiresAt:'2027-01-10'},now)
  assert.equal(ruleQuestion(chosen).open,false)
  assert.equal(ruleQuestion(edit(chosen,{rearYard:{...yard,additionLeft:36}})).open,true)
})
