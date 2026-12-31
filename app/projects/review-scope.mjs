import { measuredHouseKey, surveyFields } from './yard.mjs'

function proposalIdentity(project) {
  const { goal, rearYard, options } = project
  const estimates = options?.estimates
  return [
    goal?.existingUse, goal?.intendedUse,
    Object.keys(surveyFields).map(key => rearYard?.[key]),
    rearYard?.measurementRef, rearYard?.interior, rearYard?.noOther,
    measuredHouseKey(project.conditions?.facts),
    options?.choice?.option ?? null,
    rearYard?.planReference || null,
    estimates?.additionPlanReference || null,
    estimates?.additionFootprint ?? null,
  ]
}

export function proposalRevision(previous, next) {
  // Keep a scope's revision through unrelated saves, including evidence refresh.
  if (previous && previous.parcelScopeRevision === next.parcelScopeRevision &&
      JSON.stringify(proposalIdentity(previous)) === JSON.stringify(proposalIdentity(next))) {
    return previous.proposalRevision ?? null
  }
  return next.revision
}

export function reviewScope(project) {
  return JSON.stringify([project.proposalRevision ?? null, proposalIdentity(project)])
}
