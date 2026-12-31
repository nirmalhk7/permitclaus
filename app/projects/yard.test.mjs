import test from 'node:test'
import assert from 'node:assert/strict'
import { assessRearYard } from '../rear-yard/geometry.mjs'
import { createYardCase, measuredHouseKey, readYardInput } from './yard.mjs'
import { decisionChecks } from './options.mjs'
import { renderPacket } from './packet.mjs'

const dimensions = {
  lotWidth:'300',lotDepth:'1000',houseLeft:'0',houseFront:'50',houseWidth:'300',houseDepth:'530',
  additionLeft:'40',additionWidth:'180',additionDepth:'144', requiredYardIn:'300', noOther:'on', interior:'on',
  measurementRef:'Verified survey and site visit',sourceUrl:'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-18322', sourceLabel:'§ 134',
  controllingText:'Fixture controls',version:'2026-1',effectiveDate:'2026-01-01',reviewer:'Architect',rationale:'Fixture case',
}
const project = {id:'a',revision:5,parcel:{blockLot:'1361038',geometry:true,zoning:'RH-1'}}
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

const fact = value => ({value,source:'site',date:'2026-12-20',confidence:'measured'})
const day = '2026-12-22'
const measured = {houseWidth:fact(300),houseDepth:fact(530)}
function surveyedProject(facts) {
  return {...project,goal:{existingUse:'home',intendedUse:'same',area:200,priority:'yard'},
    conditions:{facts},rearYard:{...readYardInput(dimensions),measuredHouse:measuredHouseKey(facts)}}
}

test('withholds a yard result when measured house depth conflicts with the survey', () => {
  const packet = saved => renderPacket(saved,{createdAt:'2026-12-22T12:00:00Z',evidence:report})
  const saved = surveyedProject(measured)
  const matching = createYardCase(saved,report,day)
  assert.equal(assessRearYard(matching,matching.original).overlapIn,24)
  assert.match(packet(saved),/<svg role="img"/)

  const disputed = surveyedProject({...measured,houseDepth:fact(500)})
  const conflict = createYardCase(disputed,report,day)
  assert.equal(assessRearYard(conflict,conflict.original).status,'withheld')
  assert.match(assessRearYard(conflict,conflict.original).missing.join(' '),/Reconcile measured house dimensions/i)
  assert.doesNotMatch(packet(disputed),/<svg role="img"/)
  assert.match(packet(disputed),/Reconcile measured house dimensions/)
})

test('keeps a recorded house-depth disagreement open when the measurement date is in the future', () => {
  const disputed = surveyedProject({...measured,houseDepth:{...fact(500),date:'2099-01-01'}})
  const yard = createYardCase(disputed,report,day)
  assert.equal(assessRearYard(yard,yard.original).status,'withheld')
  const packet = renderPacket(disputed,{createdAt:day,evidence:report})
  assert.match(packet,/Reconcile measured house dimensions/)
  assert.doesNotMatch(packet,/<svg role="img"/)
})

test('keeps a resaved conflicting survey withheld until existing conditions match', () => {
  const resaved = {...surveyedProject({...measured,houseDepth:fact(500)}),revision:6}
  const yard = createYardCase(resaved,{...report,revision:'a-6'},day)
  assert.equal(assessRearYard(yard,yard.original).status,'withheld')
  const corrected = createYardCase(surveyedProject(measured),report,day)
  assert.equal(assessRearYard(corrected,corrected.original).status,'ready')
})

test('requires another survey review after changes to the saved structure inventory', () => {
  const facts = {...measured,buildings:fact('one'),attachment:fact('attached')}
  const saved = surveyedProject(facts)
  for (const change of [{buildings:fact('multiple')},{attachment:fact('detached')},{houseWidth:undefined}]) {
    const edited = {...saved,revision:6,conditions:{facts:{...facts,...change}}}
    const yard = createYardCase(edited,report)
    assert.equal(assessRearYard(yard,yard.original).status,'withheld')
    assert.deepEqual(decisionChecks(edited,report),[])
  }
  const garageEdit = {...saved,conditions:{facts:{...facts,garageNet:fact(180)}}}
  const retained = createYardCase(garageEdit,report,day)
  assert.equal(assessRearYard(retained,retained.original).overlapIn,24)
})

test('saving the survey again cannot clear a manual-review requirement', () => {
  for (const change of [{buildings:fact('multiple')},{attachment:fact('detached')}]) {
    const saved = surveyedProject({...measured,...change})
    const yard = createYardCase(saved,report)
    assert.equal(assessRearYard(yard,yard.original).status,'withheld')
    assert.deepEqual(decisionChecks(saved,report),[])
  }
})
