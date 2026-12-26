import test from 'node:test'
import assert from 'node:assert/strict'
import { saveEvidence, currentEvidence, saveYardRule } from './evidence.mjs'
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

test('explicit unchanged refresh rebinds to the active revision without changing the project revision', () => {
  const before = saveYardRule(project,rule,date)
  const edited = {...before,revision:before.revision+1}
  assert.throws(() => saveYardRule(edited,rule,date),/current evidence/)
  const refreshed = saveEvidence(edited,{parcelId:'1',revision:'a-'+(edited.revision+1),sources:before.evidence.sources},date)
  assert.equal(refreshed.revision,edited.revision)
  assert.equal(refreshed.evidence.revision,'a-'+edited.revision)
  assert.doesNotThrow(() => saveYardRule(refreshed,rule,date))
  assert.throws(() => saveEvidence(edited,{parcelId:'2',revision:'a-'+(edited.revision+1),sources:before.evidence.sources},date),/different project revision/)
  assert.throws(() => saveEvidence(edited,{parcelId:'1',revision:'a-1',sources:before.evidence.sources},date),/different project revision/)
})
test('unsupported legacy rule remains stored but current evidence withholds it', () => {
  const chicago = 'https://codelibrary.amlegal.com/codes/chicago/latest/chicago_il/0-0-0-18322'
  const legacy = saveYardRule(project,rule,date)
  legacy.evidence.sources.rule.url = chicago
  const observed = currentEvidence(legacy,date)
  assert.equal(observed.sources.rule.status,'unavailable')
  assert.equal(observed.sources.rule.url,null)
  assert.equal(legacy.evidence.sources.rule.url,chicago)
})

test('canonical default port and unversioned official guidance retain their distinct roles', () => {
  const port = sourceUrl.replace('amlegal.com/','amlegal.com:443/')
  const saved = saveYardRule(project,{...rule,sourceUrl:port},date)
  assert.equal(currentEvidence(saved,date).sources.rule.url,port)
  const guidance = {url:'https://sfplanning.org/zoning',datasetOrSection:'Zoning guidance',status:'matched',scope:'general guidance',values:[],effectiveVersion:null}
  const observed = currentEvidence({...project,evidence:{...project.evidence,sources:{rule:guidance}}},date)
  assert.equal(observed.sources.rule.url,guidance.url)
  assert.equal(observed.sources.rule.datasetOrSection,'Zoning guidance')
  assert.ok(observed.questions.some(question => question.code === 'unverified-rule'))
})
