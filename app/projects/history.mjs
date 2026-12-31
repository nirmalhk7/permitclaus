import { assessmentDay, conditionFields, confidenceLevels, factSources, usableObservationDate } from './conditions.mjs'
import { mappedCitationLabel, mappedZoningCitations } from '../evidence/mapped-citations.mjs'
import { currentChoice } from './options.mjs'
import { proposalRevision } from './review-scope.mjs'
import { savedProjectScope } from './parcel-scope.mjs'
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
  const citations = key === 'zoning' ? mappedZoningCitations(source) : []
  return [
    source.datasetOrSection,
    sourceStatus[source.status] ?? source.status,
    source.scope,
    source.values?.join(', '),
    source.sourceDate ? (source.sourceDateBasis || 'Source date')+' '+source.sourceDate.slice(0,10) : 'Source date unknown',
    ...citations.map(citation => 'Mapped citation '+mappedCitationLabel(citation)+' · '+citation.url),
    ...questions.map(question => question.text),
  ].filter(Boolean).join(' · ')
}

function factEvidence(fact) {
  if (!fact) return null
  return [factSources[fact.source],fact.date,confidenceLevels[fact.confidence]].filter(Boolean).join(' · ') || null
}

function snapshot(project) {
  const saved = project.options?.choice
  const choice = saved?.revision === project.revision ? saved : null
  return structuredClone({
    parcel:project.parcel,
    goal:project.goal,
    conditions:project.conditions ?? null,
    estimates:project.options?.estimates ?? null,
    choice:choice?.option ?? null,
    choiceReason:choice?.reason ?? null,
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

function preserveChoiceReason(history, choice) {
  if (!choice?.reason) return
  const index = history.findLastIndex(entry => entry.revision === choice.revision)
  const entry = history[index]
  if (!entry || entry.snapshot.choice !== choice.option) return
  if (Object.hasOwn(entry.snapshot,'choiceReason')) return
  // Older snapshots omitted this field. Restore it only from the matching saved choice.
  history[index] = {...entry,snapshot:{...entry.snapshot,choiceReason:choice.reason}}
}

function preserveParcelSnapshot(history, previous) {
  const entry = history.at(-1)
  if (!entry || entry.revision !== previous?.revision || entry.snapshot.parcel) return
  history[history.length-1] = {...entry,snapshot:{...entry.snapshot,parcel:structuredClone(previous.parcel)}}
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
  const parcelScopes = ['Regulatory findings',...yardScopes]
  track('Parcel zoning',previous.parcel.zoning,next.parcel.zoning,parcelScopes)
  track('Parcel boundary',Boolean(previous.parcel.geometry),Boolean(next.parcel.geometry),parcelScopes,
    available => available ? 'Mapped boundary' : 'Boundary unavailable')
  track('Parcel verification',previous.parcel.verified,next.parcel.verified,parcelScopes)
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
  preserveChoiceReason(history,previous?.options?.choice)
  preserveParcelSnapshot(history,previous)
  const current = snapshot(next)
  const details = previous ? changeList(snapshot(previous),current) : {changes:[],affected:[]}
  history.push({revision:next.revision,at,snapshot:current,...details})
  return {...next,history,proposalRevision:proposalRevision(previous,next),scenarioReview:null}
}

export function recordScenarioReview(project,{role,date,next}, now = new Date().toISOString(), currentParcel = project.parcel) {
  const day = assessmentDay(now)
  if (!currentChoice(project,day)) throw new Error('Save a current option choice before recording professional review.')
  if (savedProjectScope(project,currentParcel,project.evidence) !== 'pilot') {
    throw new Error('Confirm the parcel scope before recording professional review.')
  }
  if (!role?.trim() || !next?.trim() || !usableObservationDate(date,day)) {
    throw new Error('Enter a professional role, review date and next action.')
  }
  const review = {role:role.trim().slice(0,80),date,next:next.trim().slice(0,300),revision:project.revision,recordedAt:now}
  return {...project,scenarioReview:review,reviews:[...(project.reviews ?? []),review]}
}

export function recordPacket(project, at, context = null) {
  return {...project,packets:[...(project.packets ?? []),{revision:project.revision,at,context,checklist:project.paperwork?.version,filings:project.filings?.version}]}
}

export function revisionStatus(project, revision, context = null) {
  const packet = project.packets?.findLast(entry => entry.revision === revision)
  const sameDocuments = packet?.checklist === project.paperwork?.version && packet?.filings === project.filings?.version
  const current = revision === project.revision && sameDocuments
  const label = (packet?.context ?? null) === context ? 'Downloaded' : 'Recheck needed for'
  return {
    packet:packet ? (current ? label : 'Superseded') : null,
    exportedAt:packet?.at ?? null,
    review:project.reviews?.findLast(entry => entry.revision === revision) ?? null,
  }
}
