import assert from 'node:assert/strict'
import test from 'node:test'
import { assessConditions, saveConditions } from './conditions.mjs'

const day = '2026-12-22'
const measurement = value => ({value, source:'site', date:'2026-12-20', confidence:'measured'})
const project = {id:'test', revision:1, parcel:{blockLot:'1361038'}}
const raw = {
  houseWidth:measurement('360'), houseDepth:measurement('400'),
  garageGross:measurement('240'), garageNet:measurement(''),
  historicFootprint:{...measurement('1200'), source:'historic', date:'2010-01-01'},
  attachment:measurement('attached'),
}

test('keeps the attached garage inside the house footprint and retains historical disagreement', () => {
  const next = saveConditions(project, raw, null, day)
  const result = assessConditions(next.conditions.facts,day)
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
  const reported = assessConditions(facts,day)
  assert.deepEqual(saveConditions(project, facts, null, day).conditions.facts, facts)
  assert.ok(reported.questions.some(question => question.includes('whether the garage is attached')))
  assert.ok(reported.questions.some(question => question.includes('clear garage headroom')))
  assert.ok(reported.questions.some(question => question.includes('garage access')))

  const observed = assessConditions(Object.fromEntries(Object.entries(facts).map(([key, fact]) => [key, {
    ...fact,source:'site',confidence:'measured',
  }])),day)
  assert.ok(!observed.questions.some(question => question.includes('whether the garage is attached')))
  assert.ok(!observed.questions.some(question => question.includes('clear garage headroom')))
  assert.ok(!observed.questions.some(question => question.includes('garage access')))
})

test('records professional check and invalidates it after edited conditions', () => {
  const checked = saveConditions(project, raw, {role:'Architect', date:'2026-12-20'},day)
  assert.equal(checked.conditions.review.revision, checked.revision)
  const next = saveConditions(checked, {...raw, houseWidth:measurement('384')},null,day)
  assert.equal(next.conditions.review, null)
  assert.ok(assessConditions(saveConditions(project, {...raw, attachment:measurement('detached')},null,day).conditions.facts,day).manual)
})

test('rejects future observations and professional check dates against the assessment day', () => {
  assert.throws(() => saveConditions(project,{access:{...measurement('Side door'),date:'2099-01-01'}},null,day),/on or before/)
  assert.throws(() => saveConditions(project,raw,{role:'Architect',date:'2099-01-01'},day),/on or before/)
  assert.throws(() => saveConditions(project,{headroom:{...measurement(88),date:'2026-02-30'}},null,day),/date/)
  const check = {role:'Architect',date:day}
  const saved = saveConditions(project,{headroom:{...measurement(88),date:day}},check,day)
  assert.equal(saved.conditions.review.date,day)
  assert.equal(saved.conditions.facts.headroom.date,day)
})

for (const [date, verified] of [['1999-01-01',true],['2026-12-22',true],['2026-12-23',false],['',false],['2026-11-31',false]]) {
  test('assesses stored site observations dated '+(date || 'unknown')+' without changing the records', () => {
    const facts = JSON.parse(JSON.stringify({
      access:{...measurement('Side door'),date},headroom:{...measurement(84),date},garageNet:{...measurement(120),date},
      attachment:{...measurement('detached'),date},
    }))
    const before = structuredClone(facts)
    const result = assessConditions(facts,'2026-12-22')
    assert.equal(result.garageNet,verified ? 120 : null)
    assert.equal(result.manual,true)
    for (const prompt of ['garage access','clear garage headroom','net area available','garage is attached']) {
      assert.equal(result.questions.some(question => question.includes(prompt)),!verified)
    }
    assert.deepEqual(facts,before)
  })
}
