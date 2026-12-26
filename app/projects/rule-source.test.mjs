import test from 'node:test'
import assert from 'node:assert/strict'
import { saveYardRule } from './evidence.mjs'
const sourceUrl = 'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-18322'
const rule = {sourceUrl,sourceLabel:'§ 134',version:'2026-1',effectiveDate:'2026-01-01',controllingText:'reviewer supplied text',reviewer:'Architect',rationale:'reviewed applicability'}
const project = {id:'a',revision:2,parcel:{blockLot:'1'},evidence:{parcelId:'1',revision:'a-2',sources:{},dispositions:[]}}
const date = '2026-12-22T00:00:00Z'
test('rejects wrong jurisdiction, lookalike paths and unsupported section', () => {
  for (const url of ['https://codelibrary.amlegal.com/codes/chicago/latest/chicago_il/0-0-0-18322','https://codelibrary.amlegal.com.evil.test/codes/san_francisco/latest/sf_planning/0-0-0-18322','https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-183220']) assert.throws(() => saveYardRule(project,{...rule,sourceUrl:url},date),/§ 134/)
  assert.throws(() => saveYardRule(project,{...rule,sourceLabel:'§ 999'},date),/§ 134/)
})
test('requires operative version, date and same parcel and revision', () => {
  assert.throws(() => saveYardRule(project,{...rule,version:''},date),/version/)
  assert.throws(() => saveYardRule(project,{...rule,effectiveDate:''},date),/effective date/)
  for (const evidence of [{...project.evidence,parcelId:'2'},{...project.evidence,revision:'a-1'}]) assert.throws(() => saveYardRule({...project,evidence},rule,date),/current evidence/)
  const result = saveYardRule(project,rule,date)
  assert.equal(result.evidence.sources.rule.url,sourceUrl)
  assert.deepEqual(result.evidence.sources.rule.effectiveVersion,{version:'2026-1',effectiveDate:'2026-01-01'})
})
