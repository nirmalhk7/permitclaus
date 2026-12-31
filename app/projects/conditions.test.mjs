import assert from 'node:assert/strict'
import test from 'node:test'
import { assessConditions, saveConditions } from './conditions.mjs'

const measurement = value => ({value, source:'site', date:'2026-12-20', confidence:'measured'})
const project = {id:'test', revision:1, parcel:{blockLot:'1361038'}}
const raw = {
  houseWidth:measurement('360'), houseDepth:measurement('400'),
  garageGross:measurement('240'), garageNet:measurement(''),
  historicFootprint:{...measurement('1200'), source:'historic', date:'2010-01-01'},
  attachment:measurement('attached'),
}

test('keeps the attached garage inside the house footprint and retains historical disagreement', () => {
  const next = saveConditions(project, raw)
  const result = assessConditions(next.conditions.facts)
  assert.equal(result.houseArea, 1000)
  assert.equal(result.garageNet, null)
  assert.ok(result.questions.some(question => question.includes('historic footprint')))
  assert.ok(result.questions.some(question => question.includes('headroom')))
})

test('keeps owner-reported garage details open until direct site measurement', () => {
  const facts = {
    attachment:{value:'attached',source:'owner',date:'2026-12-20',confidence:'reported'},
    headroom:{value:84,source:'owner',date:'2026-12-20',confidence:'reported'},
    access:{value:'side door',source:'owner',date:'2026-12-20',confidence:'reported'},
  }
  const reported = assessConditions(facts)
  assert.deepEqual(saveConditions(project, facts).conditions.facts, facts)
  assert.ok(reported.questions.some(question => question.includes('whether the garage is attached')))
  assert.ok(reported.questions.some(question => question.includes('clear garage headroom')))
  assert.ok(reported.questions.some(question => question.includes('garage access')))

  const observed = assessConditions(Object.fromEntries(Object.entries(facts).map(([key, fact]) => [key, {
    ...fact,source:'site',confidence:'measured',
  }])))
  assert.ok(!observed.questions.some(question => question.includes('whether the garage is attached')))
  assert.ok(!observed.questions.some(question => question.includes('clear garage headroom')))
  assert.ok(!observed.questions.some(question => question.includes('garage access')))
})

test('records professional check and invalidates it after edited conditions', () => {
  const checked = saveConditions(project, raw, {role:'Architect', date:'2026-12-20'})
  assert.equal(checked.conditions.review.revision, checked.revision)
  const next = saveConditions(checked, {...raw, houseWidth:measurement('384')})
  assert.equal(next.conditions.review, null)
  assert.ok(assessConditions(saveConditions(project, {...raw, attachment:measurement('detached')}).conditions.facts).manual)
})
