import assert from 'node:assert/strict'
import test from 'node:test'
import { compareOptions, currentChoice, footprintEvidence, saveOptions } from './options.mjs'
import { saveConditions } from './conditions.mjs'

const project = {id:'test',revision:2,goal:{area:200,priority:'parking'},conditions:{facts:{garageNet:{value:210,source:'site'}}}}

const day = '2026-12-22'
const garageFact = (value, source = 'site', confidence = 'measured') => ({value,source,confidence,date:'2026-12-20'})

for (const [label, garageGross, garageNet, upperBound] of [
  ['measured gross and unknown net', garageFact(120), undefined, 120],
  ['measured gross and reported net', garageFact(120), garageFact(100,'owner','reported'), 120],
  ['measured gross and estimated net', garageFact(120), garageFact(100,'site','estimate'), 120],
  ['measured net is stronger', garageFact(120), garageFact(110), 110],
  ['measured net without gross', undefined, garageFact(110), 110],
  ['reported gross', garageFact(120,'owner','reported'), undefined, null],
  ['estimated gross', garageFact(120,'site','estimate'), undefined, null],
]) {
  test('applies the conversion area limit for '+label, () => {
    const saved = saveConditions(project,{garageGross,garageNet},null,day)
    const allowed = upperBound ?? 200
    assert.equal(compareOptions(saveOptions(saved,{conversionNet:allowed},day),day)[0].gain,allowed)
    const over = {conversionNet:allowed+0.01}
    if (upperBound !== null) assert.throws(() => saveOptions(saved,over,day),/exceeds the measured garage/)
    else assert.equal(saveOptions(saved,over,day).options.estimates.conversionNet,over.conversionNet)
  })
}

test('preserves a stale addition binding until the modeled rectangle is explicitly reviewed', () => {
  const rearYard = {additionLeft:40,additionWidth:180,additionDepth:120,planReference:'A1 rev A'}
  const estimate = {additionFootprint:150,additionNet:123,additionPlanReference:'A1 rev A'}
  const saved = saveOptions({...project,rearYard},estimate)
  assert.match(footprintEvidence(saved),/Areas agree/)
  const edited = {...saved,rearYard:{...rearYard,additionWidth:150,additionDepth:144}}
  assert.match(footprintEvidence(edited),/Plan evidence needs review/)
  for (const changes of [{},{conversionNet:80},{selected:'conversion',reason:'Preserve the yard'},{additionNet:124}]) {
    const reloaded = JSON.parse(JSON.stringify(saveOptions(edited,{...estimate,...changes})))
    assert.equal(reloaded.options.estimates.additionRectangle,saved.options.estimates.additionRectangle)
    assert.match(footprintEvidence(reloaded),/Plan evidence needs review/)
  }
  const confirmed = saveOptions(edited,{...estimate,confirmAddition:true})
  assert.match(footprintEvidence(confirmed),/Areas agree/)
  assert.equal(compareOptions(confirmed)[1].gain,123)
  const legacy = {...edited,options:{estimates:estimate}}
  assert.match(footprintEvidence(saveOptions(legacy,estimate)),/Plan evidence needs review/)
  assert.match(footprintEvidence(saveOptions(legacy,{...estimate,confirmAddition:true})),/Areas agree/)
})

test('compares net gain against the same target and keeps gross footprint separate', () => {
  const next = saveOptions(project,{conversionNet:'180',additionFootprint:'220'})
  const [conversion,addition] = compareOptions(next)
  assert.equal(conversion.footprint,0)
  assert.equal(conversion.delta,-20)
  assert.equal(addition.footprint,220)
  assert.equal(addition.delta,null)
})

test('invalidates a choice after project edits and only highlights priority tradeoffs', () => {
  const next = saveOptions(project,{conversionNet:'180',additionFootprint:'220',selected:'conversion',reason:'Preserve garden'})
  assert.equal(currentChoice(next).option,'conversion')
  assert.equal(currentChoice({...next,revision:next.revision+1}),null)
  const parking = compareOptions(next)
  const yard = compareOptions({...next,goal:{...next.goal,priority:'yard'}})
  assert.deepEqual(parking.map(option => option.delta),yard.map(option => option.delta))
  assert.notDeepEqual(parking.map(option => option.priority),yard.map(option => option.priority))
  assert.throws(() => saveOptions(project,{additionFootprint:'200',additionNet:'220'}),/footprint/)
})
