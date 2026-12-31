const referral = 'Where should this project be referred? The mapped district is outside the RH-1 residential pilot.'

function matchedDistrict(summary, expectedScope) {
  if (typeof summary !== 'string') return null
  const [,status,scope,district,date,...details] = summary.split(' · ')
  if (status !== 'Matched' || scope !== expectedScope) return null
  if (!/^[A-Z0-9][A-Z0-9(). /-]{0,39}$/.test(district ?? '') || !/ \d{4}-\d{2}-\d{2}$/.test(date ?? '')) return null
  return {district,questions:details.filter(detail => detail.includes('?'))}
}

export function historicalPilotExclusion(project) {
  const parcelId = project.parcel.blockLot
  for (const entry of (project.history ?? []).slice().reverse()) {
    const snapshot = entry.snapshot
    if (!parcelId || snapshot?.parcel?.blockLot !== parcelId) continue
    const parcel = matchedDistrict(snapshot.mapEvidence?.parcel,'parcel boundary')
    const zoning = matchedDistrict(snapshot.mapEvidence?.zoning,'parcel intersection')
    if (!parcel || !zoning || parcel.district !== zoning.district) continue
    if (parcel.questions.length) continue
    if (zoning.district === 'RH-1' && !zoning.questions.length) return null
    if (zoning.questions.length === 1 && zoning.questions[0] === referral) {
      return {parcelId,zoning:zoning.district,historyRevision:entry.revision}
    }
  }
  return null
}
