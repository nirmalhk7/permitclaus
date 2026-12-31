import assert from 'node:assert/strict'
import test from 'node:test'
import { updateProject } from './brief.mjs'
import { currentEvidence, evidenceRevision, saveEvidence } from './evidence.mjs'
import { recordPacket, recordScenarioReview, revisionStatus } from './history.mjs'
import { saveOptions } from './options.mjs'
import { renderPacket } from './packet.mjs'

const asOf = '2026-12-22T12:00:00Z'
const code = 'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-'
const first = {label:'RH-1',section:'209.1',url:code+'19790#rid-0-0-0-20077'}
const second = {label:'RH-1',section:'210',url:code+'68325'}
const row = values => ({status:'matched',scope:'parcel intersection',values,sourceDate:'2026-12-20',
  datasetOrSection:'Synthetic mapped observations',url:'https://data.sf.gov/d/3i4a-hu95'})
const parcel = {address:'100 Synthetic Survey Way',blockLot:'9999001',block:'9999',lot:'001',easId:'990000001',geometry:true,zoning:'RH-1'}
const project = {id:'fixture',revision:1,parcel,goal:{existingUse:'home',intendedUse:'same',area:200,priority:'parking',notes:'PRIVATE BRIEF'},
  rearYard:{planReference:'A1 rev B',additionWidth:180,additionDepth:120,additionLeft:12,rule:{}}}
const mutate = (saved, fn) => updateProject({projects:[saved]},saved,fn).projects[0]

function refresh(saved, references, zones = ['RH-1']) {
  return mutate(saved,current => saveEvidence(current,{parcelId:parcel.blockLot,revision:evidenceRevision(current),sources:{
    parcel:row(['RH-1']),zoning:{...row(zones),references},height:row(['40-X']),
    special:{...row([]),status:'no-matches'},
    rule:{...row([]),url:code+'18322',datasetOrSection:'§ 134',effectiveVersion:{version:'test-version',effectiveDate:'2026-12-01'}},
  }},asOf))
}

function reviewed(references) {
  const withEvidence = refresh(project,references)
  const selected = mutate(withEvidence,current => saveOptions(current,{selected:'addition',reason:'PRIVATE CHOICE',
    additionFootprint:150,additionNet:130,additionPlanReference:'A1 rev A'},'2026-12-22'))
  return recordPacket(recordScenarioReview(selected,{role:'Architect',date:'2026-12-22',next:'PRIVATE CONFIRMATION'},asOf),asOf)
}

const packet = saved => renderPacket(saved,{createdAt:asOf,evidence:currentEvidence(saved,asOf)})

for (const [name, references] of [
  ['section only',[{...first,section:'209.2'}]],
  ['link only',[{...first,url:code+'19790#rid-0-0-0-60331'}]],
  ['citation removal',[]],
]) {
  test('treats '+name+' as changed zoning evidence without changing the controlling rule', () => {
    const before = reviewed([first])
    const after = JSON.parse(JSON.stringify(refresh(before,references)))
    assert.equal(after.revision,before.revision+1)
    assert.equal(after.scenarioReview,null)
    assert.equal(revisionStatus(after,before.revision).packet,'Superseded')
    assert.equal(revisionStatus(after,before.revision).review.next,'PRIVATE CONFIRMATION')
    const change = after.history.at(-1).changes.find(entry => entry.label === 'Mapped zoning')
    assert.ok(change.before.includes(first.url))
    assert.match(change.before,/§209\.1/)
    const document = packet(after)
    for (const reference of references) {
      assert.ok(change.after.includes(reference.url))
      assert.ok(document.includes('href="'+reference.url+'"'))
      assert.ok(document.includes('§'+reference.section))
    }
    if (!references.length) assert.doesNotMatch(document,/rid-0-0-0-20077/)
    assert.match(document,/Professional scenario review pending/)
    assert.match(document,/§ 134.*test-version/)
    assert.match(document,/Modeled plan: A1 rev B\. Estimated plan: A1 rev A/)
    assert.match(document,/Estimated net gain 130 ft²/)
    assert.match(document,/Unknown · no cost source recorded/)
    assert.doesNotMatch(document,/PRIVATE/)
  })
}

test('keeps a review and packet current through reordered, equivalent and duplicated mapped citations', () => {
  const before = reviewed([first,second])
  const equivalent = {...first,label:' RH-1 ',section:' § 209.1 ',url:first.url.replace('.com/','.com:443/')}
  const after = refresh(before,[second,equivalent,first,second])
  assert.equal(after.revision,before.revision)
  assert.deepEqual(after.scenarioReview,before.scenarioReview)
  assert.equal(revisionStatus(after,after.revision).packet,'Downloaded')
  const document = packet(after)
  assert.equal(document.split(first.url).length,2)
  assert.equal(document.split(second.url).length,2)
})

test('still reopens review for a changed mapped district while the citation is unchanged', () => {
  const before = reviewed([first])
  const after = refresh(before,[first],['RH-1','RM-1'])
  assert.equal(after.revision,before.revision+1)
  assert.equal(after.scenarioReview,null)
  assert.equal(revisionStatus(after,before.revision).packet,'Superseded')
  assert.ok(currentEvidence(after,asOf).questions.some(question => question.code === 'multiple-zones' && question.open))
})

test('does not surface unsafe, unrecognized or unassociated references in saved evidence or packet', () => {
  const rejected = [
    'http://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-19790',
    first.url.replace('.com/','.com.invalid/'),
    first.url.replace('san_francisco','chicago'),
    code+'19790?token=PRIVATE_QUERY',
    code+'19790#PRIVATE_FRAGMENT',
    first.url.replace('https://','https://PRIVATE_CREDENTIAL@'),
    code+'../0-0-0-19790',
    first.url.replace('.com/','.com:444/'),
  ].map(url => ({...first,url}))
  rejected.push({...first,label:'PRIVATE UNASSOCIATED LABEL'}, {...first,section:'PRIVATE SECTION'})
  const before = reviewed([first])
  const after = refresh(before,[first,...rejected])
  assert.equal(after.revision,before.revision)
  assert.deepEqual(currentEvidence(after,asOf).sources.zoning.references,[first])
  assert.doesNotMatch(packet(after),/PRIVATE|com\.invalid|PRIVATE_FRAGMENT|:444/)
})
