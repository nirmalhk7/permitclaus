import assert from 'node:assert/strict'
import test from 'node:test'
import { compareOptions, decisionChecks } from './options.mjs'

const project = {
  goal: {area: 200},
  options: {estimates: {conversionNet: 180, additionNet: 215, additionFootprint: 240}},
}

test('explains which estimate crossed the owner’s area goal and leaves parking unresolved', () => {
  const checks = decisionChecks(project, null)
  assert.match(checks[0], /215 ft².*200 ft².*180 ft²/)
  assert.match(checks[0], /estimated/)
})

test('a measured garage below the goal is a limit even before an estimate is entered', () => {
  const facts = {garageNet:{value:180, source:'site', confidence:'measured', date:'2026-12-20'}}
  const input = {...project, options:null, conditions:{facts}}
  assert.match(decisionChecks(input,null,undefined,'2026-12-22')[0], /measured garage.*180 ft².*200 ft²/)
  for (const source of ['filing','historic','owner']) {
    const conditions = {facts:{garageNet:{...facts.garageNet,source}}}
    assert.deepEqual(decisionChecks({...input,conditions}, null), [])
  }
})

test('matching area outcomes and a missing estimate do not distinguish the options', () => {
  for (const conversionNet of [200, null]) {
    const estimates = {...project.options.estimates,conversionNet}
    assert.deepEqual(decisionChecks({...project, options:{estimates}}, null), [])
  }
})

test('keeps an estimate just below the goal on the short side in both comparison views', () => {
  const input = {...project,options:{estimates:{...project.options.estimates,conversionNet:199.999}}}
  assert.ok(compareOptions(input)[0].delta < 0)
  assert.match(decisionChecks(input, null)[0], /199\.999 ft²/)
})
