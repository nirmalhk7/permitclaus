import test from 'node:test'
import assert from 'node:assert/strict'
import { assessRearYard } from '../rear-yard/geometry.mjs'
import { createYardCase, readYardInput } from './yard.mjs'
import { decisionChecks } from './options.mjs'

const dimensions = {
  lotWidth:'300',lotDepth:'1000',houseLeft:'0',houseFront:'50',houseWidth:'300',houseDepth:'530',
  additionLeft:'40',additionWidth:'180',additionDepth:'144', requiredYardIn:'300', noOther:'on', interior:'on',
  measurementRef:'Verified survey and site visit',sourceUrl:'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-18322', sourceLabel:'§ 134',
  controllingText:'Fixture controls',version:'2026-1',effectiveDate:'2026-01-01',reviewer:'Architect',rationale:'Fixture case',
}
const project = {id:'a',revision:5,parcel:{blockLot:'1361038',geometry:true}}
const report = {
  parcelId:'1361038',pilot:'residential-pilot',revision:'a-5', questions:[],
  sources:{zoning:{values:['RH-1']},rule:{url:'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-18322',datasetOrSection:'§ 134',effectiveVersion:{version:'2026-1',effectiveDate:'2026-01-01'}}},
}

test('binds surveyed input to this parcel and withholds geometry for an open overlay', () => {
  const entry = readYardInput(dimensions)
  const saved = {...project,rearYard:entry}
  const reviewed = createYardCase(saved,report)
  assert.equal(assessRearYard(reviewed,reviewed.original).overlapIn,24)
  const unresolved = createYardCase(saved,{...report,questions:[{source:'special',open:true}]})
  assert.equal(assessRearYard(unresolved,unresolved.original).status,'withheld')
  assert.throws(() => readYardInput({...dimensions,interior:null}),/interior/)
})

test('shows the separate surveyed overlap only while the evidence supports it', () => {
  const saved = {...project,goal:{area:200},rearYard:readYardInput(dimensions)}
  assert.match(decisionChecks(saved,report)[0], /overlaps the reviewed rear-yard line by 24 in/)
  const expanded = {...saved,rearYard:{...saved.rearYard,lotDepth:1024}}
  assert.deepEqual(decisionChecks(expanded,report), [])
  const unresolved = {...report,questions:[{source:'special',open:true}]}
  assert.deepEqual(decisionChecks(saved,unresolved), [])
})

test('legacy out-of-jurisdiction rule is retained but never produces a yard result', () => {
  const chicago = 'https://codelibrary.amlegal.com/codes/chicago/latest/chicago_il/0-0-0-18322'
  const saved = {...project,rearYard:{...readYardInput(dimensions),rule:{...readYardInput(dimensions).rule,sourceUrl:chicago}}}
  const legacy = {...report,sources:{...report.sources,rule:{...report.sources.rule,url:chicago}}}
  const yard = createYardCase(saved,legacy)
  assert.equal(assessRearYard(yard,yard.original).status,'withheld')
  assert.equal(saved.rearYard.rule.sourceUrl,chicago)
})

test('equivalent default HTTPS port remains valid through yard evaluation', () => {
  const input = readYardInput({...dimensions,sourceUrl:dimensions.sourceUrl.replace('amlegal.com/','amlegal.com:443/')})
  const caseData = createYardCase({...project,rearYard:input},report)
  assert.equal(assessRearYard(caseData,caseData.original).overlapIn,24)
})
