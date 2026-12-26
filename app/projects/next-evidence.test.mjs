import test from 'node:test'
import assert from 'node:assert/strict'
import { nextEvidence } from './next-evidence.mjs'
import { readYardInput } from './yard.mjs'

const values = {lotWidth:'300',lotDepth:'1000',houseLeft:'0',houseFront:'50',houseWidth:'300',houseDepth:'580',additionLeft:'40',additionWidth:'180',additionDepth:'120',requiredYardIn:'250',noOther:'on',interior:'on',measurementRef:'fixture survey',sourceUrl:'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-18322',sourceLabel:'§ 134',controllingText:'fixture',version:'1',effectiveDate:'2026-01-01',reviewer:'Architect',rationale:'fixture'}
const project = {id:'a',revision:5,parcel:{blockLot:'1',geometry:true},rearYard:readYardInput(values)}
const report = {parcelId:'1',pilot:'residential-pilot',revision:'a-5',questions:[],sources:{zoning:{values:['RH-1']},rule:{url:'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-18322',datasetOrSection:'§ 134',effectiveVersion:{version:'1',effectiveDate:'2026-01-01'}}}}

test('bounds and independent check remain partial and revision bound', () => {
  for (const [depth, fragment] of [[119,'depth condition met only'],[120,'depth condition met only'],[121,'1 in overlap']]) {
    const result = nextEvidence({...project,rearYard:{...project.rearYard,additionDepth:depth}},report,{min:119,max:121})
    assert.match(result.dependency,new RegExp(fragment)); assert.match(result.fact,depth === 119 ? /does not cross/ : /range crosses/); assert.equal(result.revision,5); assert.match(result.source,/fixture survey/); assert.doesNotMatch(result.source,/undefined/)
  }
  assert.match(nextEvidence({...project,revision:6},report).fact,/No survey uncertainty range/)
})
test('point, absent and open stale evidence withhold geometry', () => {
  assert.match(nextEvidence({...project,parcel:{...project.parcel,geometry:null}},report).fact,/point alone/)
  assert.match(nextEvidence(project,null).fact,/exact parcel/)
  assert.match(nextEvidence(project,{...report,questions:[{open:true,text:'Stale overlay needs review'}]}).fact,/Stale overlay/)
})
