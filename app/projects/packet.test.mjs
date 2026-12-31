import assert from 'node:assert/strict'
import test from 'node:test'
import { renderPacket } from './packet.mjs'

const date = '2026-12-21T12:00:00.000Z'
const project = {
  id:'project-1',number:1,revision:3,
  parcel:{address:'Test <script> Avenue',easId:'301024',blockLot:'1361038',block:'1361',lot:'038',geometry:true,zoning:'RH-1'},
  goal:{existingUse:'home',intendedUse:'same',area:200,priority:'parking',notes:'PRIVATE NOTE'},
  options:{estimates:{conversionNet:180,additionFootprint:220},choice:{option:'conversion',revision:3,reason:'PRIVATE REASON'}},
}

test('exports the saved revision with option-specific preparation and unresolved evidence', () => {
  const original = renderPacket(project,{createdAt:date})
  assert.match(original,/measured interior conditions/i)
  assert.match(original,/concurrent review/i)
  assert.match(original,/DBI/)
  assert.match(original,/Review overlay and controlling-rule evidence/)
  assert.match(original,/\bRevision 3\b/)
  assert.doesNotMatch(original,/<script>|PRIVATE|@import/)
  const addition = renderPacket({...project,options:{...project.options,choice:{option:'addition',revision:3}}},{createdAt:date})
  assert.match(addition,/site dimensions and proposed footprint/i)
})

test('unsupported use only exports scope and referral', () => {
  const html = renderPacket({...project,goal:{...project.goal,existingUse:'storefront'}},{createdAt:date})
  assert.match(html,/Scope and referral/)
  assert.doesNotMatch(html,/180 ft²|Department of Building Inspection|candidate options/i)
})

test('keeps missing cost sources unknown for both options and in the packet', () => {
  const html = renderPacket(project,{createdAt:date})
  assert.equal((html.match(/Cost and budget · Unknown · no cost source recorded\./g) ?? []).length,2)
})

test('stale references and missing sources remain open questions', () => {
  const html = renderPacket(project,{createdAt:'2028-01-01T00:00:00Z', sources:[]})
  assert.match(html,/Verify current agency guidance/)
})

test('packet does not link an unsupported legacy jurisdiction as controlling evidence', () => {
  const chicago = 'https://codelibrary.amlegal.com/codes/chicago/latest/chicago_il/0-0-0-18322'
  const report = {parcelId:project.parcel.blockLot,revision:'project-1-3',pilot:'residential-pilot',questions:[],sources:{rule:{url:chicago,datasetOrSection:'§ 134',status:'matched',scope:'reviewed',values:[],effectiveVersion:{version:'1',effectiveDate:'2026-01-01'}}}}
  const packet = renderPacket(project,{createdAt:date,evidence:report})
  assert.doesNotMatch(packet,/codes\/chicago/)
  assert.match(packet,/Unverified legacy rule/)
  assert.equal(report.sources.rule.url,chicago)
})

test('unversioned public guidance remains visible without becoming a controlling rule', () => {
  const guidance = {url:'https://sfplanning.org/zoning',datasetOrSection:'Zoning guidance',status:'matched',scope:'general guidance',values:[],effectiveVersion:null}
  const report = {parcelId:project.parcel.blockLot,revision:'project-1-3',pilot:'residential-pilot',questions:[],sources:{rule:guidance}}
  const packet = renderPacket(project,{createdAt:date,evidence:report})
  assert.match(packet,/href="https:\/\/sfplanning.org\/zoning"/)
  assert.match(packet,/Zoning guidance/)
  assert.doesNotMatch(packet,/Unverified legacy rule/)
})

test('comparison and packet use the same area and plan evidence', async () => {
  const { compareOptions, footprintEvidence, saveOptions } = await import('./options.mjs')
  const yard = {additionWidth:180, additionDepth:120, additionLeft:40, rule:{}, planReference:'A1 rev A'}
  const draft = {...project, rearYard:yard}
  const save = (footprint, gain, reference) => saveOptions(draft,{
    additionFootprint:footprint, additionNet:gain, additionPlanReference:reference, confirmAddition:true,
  })
  const matched = save('150','130','A1 rev A')
  const mismatch = save('360','320','A1 rev A')
  const stale = {...matched, rearYard:{...yard, planReference:'A1 rev B'}}
  const shifted = {...matched, rearYard:{...yard, additionLeft:45}}
  const missing = save('150','130','')
  const mismatchPacket = renderPacket(stale,{createdAt:date})
  assert.match(mismatchPacket,/Modeled plan: A1 rev B/)
  assert.match(mismatchPacket,/Estimated plan: A1 rev A/)
  assert.match(mismatchPacket,/Estimated net gain 130 ft²/)
  assert.match(renderPacket(missing,{createdAt:date}),/Estimated plan: Unknown/)
  for (const [saved,expected,gain] of [
    [matched,/agree to 0.01 ft²/,130],
    [mismatch,/150 ft².*360 ft².*Areas differ/,320],
    [stale,/Plan evidence needs review/,130],
    [shifted,/Plan evidence needs review/,130],
    [missing,/Plan reference missing/,130],
  ]) {
    const finding = footprintEvidence(saved)
    assert.match(finding, expected)
    assert.ok(renderPacket(saved,{createdAt:date}).includes(finding))
    assert.equal(compareOptions(saved)[1].gain,gain)
  }
})
