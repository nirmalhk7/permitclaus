import assert from 'node:assert/strict'
import test from 'node:test'
import { compareOptions, currentChoice, saveOptions } from './options.mjs'

const project = {id:'test',revision:2,goal:{area:200,priority:'parking'},conditions:{facts:{garageNet:{value:210,source:'site'}}}}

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
