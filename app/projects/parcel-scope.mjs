export const parcelScopeNotice = 'The current parcel record differs from the saved scope. Reconcile the parcel scope before using the comparison.'
export const parcelEvidenceNotice = 'Refresh parcel evidence for the reconciled scope before using the comparison.'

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
  return evidence?.parcelId === saved.blockLot && evidence?.pilot === 'outside-pilot' ? 'outside' : scope
}

export function confirmsParcelScope(parcel, report) {
  const records = [report.sources.parcel,report.sources.zoning]
  if (!records.every(source => source?.status === 'matched')) return false
  if (report.questions.some(question => question.open && ['parcel','zoning'].includes(question.source) && question.code !== 'outside-pilot')) return false
  const [boundary,zoning] = records
  if (parcel.geometry && (boundary.scope !== 'parcel boundary' || zoning.scope !== 'parcel intersection')) return false
  return records.every(source => source.values.length === 1 && source.values[0] === parcel.zoning)
}
