import { conditionFields, confidenceLevels, factSources } from './conditions.mjs'
import { currentChoice } from './options.mjs'
import { proposalRevision } from './review-scope.mjs'
import { surveyFields } from './yard.mjs'

const ruleFor = project => project.evidence?.rule ?? project.evidence?.sources?.rule?.effectiveVersion ?? null

const mapLabels = {
  parcel:'City parcel record', zoning:'Mapped zoning', height:'Mapped height and bulk', special:'Mapped special-use districts',
}
const sourceStatus = {
  matched:'Matched', 'no-matches':'No mapped matches', unavailable:'Unavailable', timeout:'Timed out', archive:'Archive',
}

function mapEvidence(report, key) {
  const source = report?.sources?.[key]
  if (!source) return null
  const questions = (report.questions ?? []).filter(question => question.source === key && question.open)
  return [
    source.datasetOrSection,
    sourceStatus[source.status] ?? source.status,
    source.scope,
    source.values?.join(', '),
    source.sourceDate ? (source.sourceDateBasis || 'Source date')+' '+source.sourceDate.slice(0,10) : 'Source date unknown',
    ...questions.map(question => question.text),
  ].filter(Boolean).join(' · ')
}

function factEvidence(fact) {
  if (!fact) return null
  return [factSources[fact.source],fact.date,confidenceLevels[fact.confidence]].filter(Boolean).join(' · ') || null
}

function snapshot(project) {
  return structuredClone({
    goal:project.goal,
    conditions:project.conditions ?? null,
    estimates:project.options?.estimates ?? null,
    choice:project.options?.choice?.revision === project.revision ? project.options.choice.option : null,
    rule:ruleFor(project),
    mapEvidence:Object.fromEntries(Object.keys(mapLabels).map(key => [key,mapEvidence(project.evidence,key)])),
    ruleSource:project.evidence?.sources?.rule ? {
      status:project.evidence.sources.rule.status,
      section:project.evidence.sources.rule.datasetOrSection,
      url:project.evidence.sources.rule.url,
    } : null,
    yard:project.rearYard ? {
      ...Object.fromEntries(Object.keys(surveyFields).map(key => [key,project.rearYard[key]])),
      measurementRef:project.rearYard.measurementRef,
      planReference:project.rearYard.planReference,
      noOther:project.rearYard.noOther,
    } : null,
  })
}

function changeList(previous, next) {
  const changes = []
  const affected = new Set()
  function track(label, before, after, scopes, display = change => change) {
    if (JSON.stringify(before ?? null) === JSON.stringify(after ?? null)) return
    changes.push({label,before:display(before) ?? null,after:display(after) ?? null})
    for (const scope of scopes) affected.add(scope)
  }
  for (const [key,label] of Object.entries({area:'Goal area (ft²)',priority:'Owner priority',existingUse:'Existing use',intendedUse:'Intended use'})) {
    track(label,previous.goal[key],next.goal[key],['Client choice'])
  }
  for (const [key,field] of Object.entries(conditionFields)) {
    const scopes = ['garageGross','garageNet','headroom','attachment','access','use','parking'].includes(key) ?
      ['Garage conversion','Client choice'] : ['Existing conditions','Client choice']
    const before = previous.conditions?.facts[key]
    const after = next.conditions?.facts[key]
    track(field.label,before?.value,after?.value,scopes)
    track(field.label+' evidence',factEvidence(before),factEvidence(after),scopes)
  }
  const yardScopes = ['Rear addition','Client choice']
  track('Conversion net estimate (ft²)',previous.estimates?.conversionNet,next.estimates?.conversionNet,['Garage conversion','Client choice'])
  track('Addition net estimate (ft²)',previous.estimates?.additionNet,next.estimates?.additionNet,yardScopes)
  track('Addition footprint (ft²)',previous.estimates?.additionFootprint,next.estimates?.additionFootprint,yardScopes)
  track('Modeled addition plan',previous.yard?.planReference || null,next.yard?.planReference || null,yardScopes)
  track('Estimated addition plan',previous.estimates?.additionPlanReference || null,next.estimates?.additionPlanReference || null,yardScopes)
  for (const [key,label] of Object.entries(surveyFields)) {
    track(label,previous.yard?.[key],next.yard?.[key],yardScopes)
  }
  track('Survey reference',previous.yard?.measurementRef,next.yard?.measurementRef,yardScopes)
  track('No other structures observed',previous.yard?.noOther,next.yard?.noOther,yardScopes,
    value => value === undefined ? null : value ? 'Verified' : 'Confirmation pending')
  track('Rear-yard rule source',previous.ruleSource,next.ruleSource,['Regulatory findings',...yardScopes],
    source => source ? [sourceStatus[source.status] ?? source.status,source.section,source.url].filter(Boolean).join(' · ') : null)
  for (const [key,label] of Object.entries(mapLabels)) {
    track(label,previous.mapEvidence[key],next.mapEvidence[key],['Regulatory findings','Rear addition','Client choice'])
  }
  track('Client choice',previous.choice,next.choice,['Client choice'])
  track('Controlling rule',previous.rule,next.rule,['Regulatory findings','Client choice'],
    rule => rule ? [rule.version,rule.effectiveDate].filter(Boolean).join(' · ') : null)
  return {changes,affected:[...affected]}
}

export function appendRevision(previous, next, at = new Date().toISOString()) {
  if (previous && (previous.id !== next.id || previous.parcel.easId !== next.parcel.easId ||
      previous.parcel.blockLot !== next.parcel.blockLot || next.revision !== previous.revision+1)) {
    throw new Error('Revision must belong to this project and follow its current revision.')
  }
  const history = previous?.history ? [...previous.history] : []
  if (previous && !history.length) {
    history.push({revision:previous.revision,at:null,snapshot:snapshot(previous),changes:[],affected:[]})
  }
  const current = snapshot(next)
  const details = previous ? changeList(snapshot(previous),current) : {changes:[],affected:[]}
  history.push({revision:next.revision,at,snapshot:current,...details})
  return {...next,history,proposalRevision:proposalRevision(previous,next),scenarioReview:null}
}

export function recordScenarioReview(project,{role,date,next}, now = new Date().toISOString()) {
  if (!currentChoice(project)) throw new Error('Save a current option choice before recording professional review.')
  const parsed = new Date(date)
  if (!role?.trim() || !next?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.valueOf()) ||
      parsed.toISOString().slice(0,10) !== date || date > now.slice(0,10)) {
    throw new Error('Enter a professional role, review date and next action.')
  }
  const review = {role:role.trim().slice(0,80),date,next:next.trim().slice(0,300),revision:project.revision,recordedAt:now}
  return {...project,scenarioReview:review,reviews:[...(project.reviews ?? []),review]}
}

export function recordPacket(project, at) {
  return {...project,packets:[...(project.packets ?? []),{revision:project.revision,at}]}
}

export function revisionStatus(project, revision) {
  const packet = project.packets?.findLast(entry => entry.revision === revision)
  return {
    packet:packet ? (revision === project.revision ? 'Downloaded' : 'Superseded') : null,
    exportedAt:packet?.at ?? null,
    review:project.reviews?.findLast(entry => entry.revision === revision) ?? null,
  }
}
