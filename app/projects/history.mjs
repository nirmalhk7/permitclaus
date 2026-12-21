import { conditionFields } from './conditions.mjs'

const ruleFor = project => project.evidence?.rule ?? project.evidence?.sources?.rule?.effectiveVersion ?? null

function snapshot(project) {
  return structuredClone({
    goal:project.goal,
    conditions:project.conditions ?? null,
    estimates:project.options?.estimates ?? null,
    choice:project.options?.choice?.revision === project.revision ? project.options.choice.option : null,
    rule:ruleFor(project),
    yard:project.rearYard ? {depth:project.rearYard.additionDepth,width:project.rearYard.additionWidth} : null,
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
    track(field.label,previous.conditions?.facts[key],next.conditions?.facts[key],scopes,
      fact => fact?.value)
  }
  for (const [key,label] of Object.entries({
    conversionNet:'Conversion net estimate (ft²)',additionNet:'Addition net estimate (ft²)',additionFootprint:'Addition footprint (ft²)',
  })) {
    track(label,previous.estimates?.[key],next.estimates?.[key],[key === 'conversionNet' ? 'Garage conversion' : 'Rear addition','Client choice'])
  }
  track('Rear addition depth (in)',previous.yard?.depth,next.yard?.depth,['Rear addition','Client choice'])
  track('Rear addition width (in)',previous.yard?.width,next.yard?.width,['Rear addition','Client choice'])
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
  return {...next,history,scenarioReview:null}
}

export function recordScenarioReview(project,{role,date,next}, now = new Date().toISOString()) {
  if (project.options?.choice?.revision !== project.revision) throw new Error('Save a current option choice before recording professional review.')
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
