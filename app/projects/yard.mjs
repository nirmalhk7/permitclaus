import { supportedRule, safeRuleEvidence } from './reviewed-rule.mjs'
import { maxMeasuredIn } from '../rear-yard/geometry.mjs'
import { assessConditions, assessmentDay, recordedSiteMeasurement } from './conditions.mjs'

export const surveyFields = {
  lotWidth:'Measured parcel width (in)',
  lotDepth:'Measured parcel depth (in)',
  houseLeft:'House offset from left parcel edge (in)',
  houseFront:'House offset from front parcel edge (in)',
  houseWidth:'Measured house width (in)',
  houseDepth:'Measured house depth (in)',
  additionLeft:'Addition offset from left parcel edge (in)',
  additionWidth:'Addition width (in)',
  additionDepth:'Addition depth (in)',
  requiredYardIn:'Reviewed required rear-yard depth (in)',
}

export function readYardInput(values) {
  if (!values.interior) throw new Error('Confirm a measured rectangular interior lot with identified front and rear edges.')
  const dimensions = Object.fromEntries(Object.entries(surveyFields).map(([key,label]) => {
    const text = String(values[key] ?? '')
    const value = Number(text)
    const min = key.endsWith('Left') || key === 'houseFront' ? 0 : 1
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(value) || value < min || value > maxMeasuredIn) {
      throw new Error(label+' needs a measured whole-inch value.')
    }
    return [key,value]
  }))
  const rule = Object.fromEntries(['sourceUrl','sourceLabel','controllingText','version','effectiveDate','reviewer','rationale']
    .map(key => [key,String(values[key] || '').trim().slice(0,1000)]))
  const measurementRef = String(values.measurementRef || '').trim().slice(0,200)
  if (!measurementRef) throw new Error('Cite the survey and how the front and rear edges were identified.')
  return {...dimensions,measurementRef,planReference:String(values.planReference ?? '').trim().slice(0,200),noOther:Boolean(values.noOther),interior:true,rule:{...rule,requiredYardIn:dimensions.requiredYardIn}}
}

export const measuredHouseKey = facts => JSON.stringify(['houseWidth','houseDepth','buildings','attachment']
  .map(key => facts?.[key]?.value ?? null))

export function createYardCase(project,evidence,day = assessmentDay()) {
  const yard = project.rearYard
  if (!yard) return null
  const report = evidence?.parcelId === project.parcel.blockLot ? safeRuleEvidence(evidence) : null
  const zoning = report?.sources.zoning?.values ?? []
  const ready = report?.pilot === 'residential-pilot' && report.questions.every(question => !question.open)
  const rule = report?.sources.rule?.effectiveVersion
  const matchesRule = supportedRule(yard.rule.sourceUrl,yard.rule.sourceLabel) && rule?.version === yard.rule.version && rule?.effectiveDate === yard.rule.effectiveDate && supportedRule(report?.sources.rule?.url,report?.sources.rule?.datasetOrSection)
  const facts = project.conditions?.facts
  const staleHouse = yard.measuredHouse !== undefined && yard.measuredHouse !== measuredHouseKey(facts)
  const houseConflict = ['houseWidth','houseDepth'].some(key => {
    // An unresolved disagreement still blocks the diagram when the observation date needs review.
    const value = recordedSiteMeasurement(facts?.[key])
    return value !== null && value !== yard[key]
  })
  const front = [[0,0],[yard.lotWidth,0]]
  const rear = [[0,yard.lotDepth],[yard.lotWidth,yard.lotDepth]]
  return {
    kind:'reviewed', parcelId:project.parcel.blockLot,
    evidenceRevision:report?.revision ?? 'review-pending',
    zones:zoning,
    overlays:{status:ready ? 'resolved' : 'unresolved',evidenceRef:report?.revision ?? ''},
    site:{
      geometryKind:project.parcel.geometry ? 'polygon' : 'point',
      lotType:yard.interior ? 'interior' : 'unknown',
      units:'survey-local-inches', parcelRingIn:[front[0],front[1],rear[1],rear[0]],
      orientation:{frontEdgeIn:front,rearEdgeIn:rear,evidenceRef:yard.measurementRef},
      house:{minX:yard.houseLeft,maxX:yard.houseLeft+yard.houseWidth,minY:yard.houseFront,maxY:yard.houseFront+yard.houseDepth},
      otherStructures:yard.noOther ? [] : null,
      structuresVerified:yard.noOther && !staleHouse && !assessConditions(facts,day).manual,
      measurementConflict:houseConflict,
      measurementRef:yard.measurementRef,
    },
    rule:matchesRule ? yard.rule : null,
    original:{leftIn:yard.additionLeft,widthIn:yard.additionWidth,depthIn:yard.additionDepth,stories:1,revision:project.id+'-'+(yard.revision ?? project.revision)},
    nextReviewer:'Architect and SF Planning',
  }
}
