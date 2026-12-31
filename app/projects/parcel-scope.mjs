import { historicalPilotExclusion } from './legacy-pilot-evidence.mjs'

export const parcelScopeNotice = 'The current parcel record differs from the saved scope. Reconcile the parcel scope before using the comparison.'
export const parcelEvidenceNotice = 'Refresh parcel evidence for the reconciled scope before using the comparison.'
export const pilotExclusionNotice = 'Earlier parcel and zoning evidence placed this project outside the residential pilot. Matching evidence is needed to revisit eligibility.'

function compatibleId(saved, current) {
  return saved == null || current == null || saved === current
}

export function sameParcel(saved, current) {
  return (saved.blockLot ?? null) === (current.blockLot ?? null) && compatibleId(saved.easId,current.easId)
}

export function projectScope(parcel, goal) {
  if (parcel.zoning && !/^(?:RH|RM|RTO)-[A-Z0-9]+$/.test(parcel.zoning)) return 'outside'
  if (goal.existingUse !== 'home' || goal.intendedUse !== 'same') return 'planning'
  if (!parcel.geometry) return 'geometry'
  return parcel.zoning ? 'pilot' : 'planning'
}

export function savedProjectScope(project, current = project.parcel, evidence = null) {
  const saved = project.parcel
  if (!sameParcel(saved,current)) return 'reconcile'
  const districtChanged = (saved.zoning || null) !== (current.zoning || null)
  const boundaryChanged = Boolean(saved.geometry) !== Boolean(current.geometry)
  if (districtChanged || boundaryChanged || !compatibleId(saved.verified,current.verified)) return 'reconcile'
  const scope = projectScope(saved,project.goal)
  if (scope !== 'pilot') return scope
  if (project.parcelEvidencePending) return 'parcel-evidence'
  const reportedOutside = evidence?.parcelId === saved.blockLot && evidence?.pilot === 'outside-pilot'
  return reportedOutside || retainedPilotExclusion(project) ? 'outside' : scope
}

export function confirmsParcelScope(parcel, report) {
  const records = [report.sources.parcel,report.sources.zoning]
  if (!records.every(source => source?.status === 'matched')) return false
  if (report.questions.some(question => question.open && ['parcel','zoning'].includes(question.source) && question.code !== 'outside-pilot')) return false
  const [boundary,zoning] = records
  if (parcel.geometry && (boundary.scope !== 'parcel boundary' || zoning.scope !== 'parcel intersection')) return false
  return records.every(source => source.values?.length === 1 && source.values[0] === parcel.zoning)
}

function affirmedPilotDecision(parcel, report) {
  const zoning = report?.sources?.parcel?.values?.[0]
  if (!zoning || report.parcelId !== parcel.blockLot) return null
  if (!Array.isArray(report.questions)) return null
  if (!confirmsParcelScope({...parcel,zoning},report)) return null
  if (report.pilot === 'outside-pilot') {
    return {exclusion:{parcelId:report.parcelId,zoning,revision:report.revision}}
  }
  return report.pilot === 'residential-pilot' && zoning === parcel.zoning ? {exclusion:null} : null
}

function lastAffirmedPilotDecision(parcel, report) {
  for (let earlier = report; earlier; earlier = earlier.previous) {
    const decision = affirmedPilotDecision(parcel,earlier)
    if (decision) return decision
  }
  return null
}

export function retainedPilotExclusion(project) {
  const {parcel,pilotExclusion,evidence} = project
  if (pilotExclusion !== undefined) return pilotExclusion?.parcelId === parcel.blockLot ? pilotExclusion : null
  // Older briefs may still carry the last affirmative report under the latest failed refresh.
  const decision = lastAffirmedPilotDecision(parcel,evidence)
  if (decision) return decision.exclusion
  // The earlier reconciliation flow cleared this flag only after matching evidence.
  const confirmedAdoption = project.parcelScopeRevision && project.parcelEvidencePending === false
  if (confirmedAdoption && parcel.zoning && parcel.zoning !== 'RH-1') return {parcelId:parcel.blockLot,zoning:parcel.zoning}
  // Earlier refreshes compacted old reports. Recover a matching referral from its recorded revision.
  return historicalPilotExclusion(project)
}

export function pilotExclusionAfterRefresh(project, report) {
  const decision = affirmedPilotDecision(project.parcel,report)
  return decision ? decision.exclusion : retainedPilotExclusion(project)
}
