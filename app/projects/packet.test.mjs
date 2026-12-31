import assert from 'node:assert/strict'
import test from 'node:test'
import { confidenceLevels, factSources, saveConditions } from './conditions.mjs'
import { recordScenarioReview } from './history.mjs'
import { compareOptions, footprintEvidence, saveOptions } from './options.mjs'
import { renderPacket } from './packet.mjs'

const date = '2026-12-21T12:00:00.000Z'
const day = date.slice(0,10)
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

test('exports legacy observations only as verified by the packet date without leaking private text', () => {
  const observed = value => ({value,source:'site',confidence:'measured',date:'2026-12-23'})
  const saved = {...project,conditions:{facts:{
    access:observed('PRIVATE ACCESS DETAIL'),headroom:observed(84),garageGross:observed(120),garageNet:observed(110),
  }}}
  const before = renderPacket(saved,{createdAt:'2026-12-23T00:59:59+01:00'})
  assert.match(before,/Verify garage access during the site visit/)
  assert.match(before,/Measure clear garage headroom/)
  assert.match(before,/Measured garage net area Unknown/)
  assert.match(before,/Estimated net gain 180 ft²/)
  assert.match(before,/Date pending verification/)
  assert.match(before,/Prepared 2026-12-22/)
  assert.doesNotMatch(before,/PRIVATE/)
  const after = renderPacket(saved,{createdAt:'2026-12-22T23:00:00-01:00'})
  assert.doesNotMatch(after,/Verify garage access|Measure clear garage headroom|Date pending verification|PRIVATE/)
  assert.match(after,/Measured garage net area 110 ft²/)
  assert.match(after,/exceeds the measured garage net area of 110 ft²/)
  assert.match(after,/Prepared 2026-12-23/)
})

test('withholds a saved conversion that exceeds corrected gross area and keeps the underlying evidence', () => {
  const measured = value => ({value,source:'site',confidence:'measured',date:'2026-12-20'})
  const yard = {additionLeft:40,additionWidth:180,additionDepth:120,planReference:'A1 rev B',rule:{}}
  const larger = saveConditions({...project,rearYard:yard},{garageGross:measured(220),garageNet:measured(210)},null,day)
  const selected = saveOptions(larger,{
    conversionNet:200,selected:'conversion',reason:'Keep the yard',
    additionFootprint:150,additionNet:130,additionPlanReference:'A1 rev A',
  },day)
  const corrected = JSON.parse(JSON.stringify(saveConditions(selected,{garageGross:measured(120)},null,day)))
  const packet = renderPacket(corrected,{createdAt:date})
  assert.equal(corrected.options.estimates.conversionNet,200)
  assert.equal(compareOptions(corrected,day)[0].gain,null)
  assert.match(packet,/exceeds the measured garage gross area of 120 ft²/)
  assert.match(packet,/Measured garage net area Unknown/)
  assert.match(packet,/Garage gross area \(ft²\) · 120 · Site measurement or observation/)
  assert.match(packet,/Measure the net area available for conversion/)
  assert.match(packet,/Modeled plan: A1 rev B\. Estimated plan: A1 rev A/)
  assert.match(packet,/Estimated net gain 130 ft²/)
  assert.doesNotMatch(packet,/Estimated net gain 200 ft²/)

  const legacy = {...corrected,options:{...corrected.options,choice:{...selected.options.choice,revision:corrected.revision}}}
  assert.match(renderPacket(legacy,{createdAt:date}),/Preferred path<\/strong> Undecided/)
  assert.throws(() => recordScenarioReview(legacy,{role:'Architect',date:'2026-12-20',next:'Review plans'},date),/Save a current option choice/)
  assert.equal(compareOptions(saveOptions(corrected,{conversionNet:100},day),day)[0].gain,100)
})

for (const [source, sourceLabel] of Object.entries(factSources)) {
  for (const [confidence, confidenceLabel] of Object.entries(confidenceLevels)) {
    test('uses garage area evidence from '+source+' with '+confidence+' confidence', () => {
      const garageNet = {value:180,source,confidence,date:'2026-12-20'}
      const measured = source === 'site' && confidence === 'measured'
      const previous = saveOptions(project,{conversionNet:190})
      const reopened = JSON.parse(JSON.stringify(saveConditions(previous,{garageNet},null,day)))
      const packet = renderPacket(reopened,{createdAt:date})
      const measurePrompt = 'Measure the net area available for conversion.'
      assert.deepEqual(reopened.conditions.facts.garageNet,garageNet)
      assert.ok(packet.includes('Garage net usable area (ft²) · 180 · '+sourceLabel+' · '+garageNet.date+' · '+confidenceLabel))
      assert.ok(packet.includes('Measured garage net area '+(measured ? '180 ft²' : 'Unknown')))
      assert.equal(packet.includes(measurePrompt),!measured)
      assert.equal(compareOptions(reopened,day)[0].gain,measured ? null : 190)
      assert.ok(packet.includes('Estimated net gain '+(measured ? 'Unknown' : '190 ft²')))
      if (measured) assert.throws(() => saveOptions(reopened,{conversionNet:190},day),/exceeds the measured garage net area/)
      else assert.equal(saveOptions(reopened,{conversionNet:190},day).options.estimates.conversionNet,190)
    })
  }
}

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

test('comparison and packet use the same area and plan evidence', () => {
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
