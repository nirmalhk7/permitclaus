import { withMappedZoningCitations } from './mapped-citations.mjs'

// Product review threshold for DataSF map observations. It is never an effective date.
export const MAP_SOURCE_MAX_AGE_DAYS = 180
const day = 86_400_000
const mapSources = ['parcel', 'zoning', 'height', 'special']
const sourceLabels = {
  parcel:'parcel record', zoning:'zoning districts', height:'height and bulk districts',
  special:'special-use districts', rule:'controlling rule'
}

function time(value) {
  return typeof value === 'string' && value.trim() ? Date.parse(value) : NaN
}

function verifiedVersion(source, now) {
  const version = source?.effectiveVersion
  return source?.status === 'matched' && version?.version?.trim() &&
    time(version.effectiveDate) <= now
    ? version : null
}

function versionKey(version) {
  return version ? JSON.stringify([version.version, version.effectiveDate]) : null
}

function eligibleDisposition(entry, question, now) {
  return entry?.evidenceKey === question.evidenceKey &&
    ['reviewed','refer-to-planning'].includes(entry.outcome) &&
    entry.reviewerRole?.trim() && entry.rationale?.trim() &&
    time(entry.reviewedAt) <= now && time(entry.reviewedAt) < time(entry.expiresAt)
}

/** @param {import('./reconcile.mjs').ReconcileInput} input */
export function reconcileEvidence({parcelId, revision, asOf, sources, prior = null, dispositions = [], proposalScope}) {
  const now = time(asOf)
  if (!parcelId || !revision || !Number.isFinite(now)) throw new TypeError('Parcel, revision and review date required')
  if (prior && (prior.parcelId !== parcelId || prior.revision === revision))
    throw new TypeError('Prior evidence must be for the same parcel at a different revision')

  sources = Object.fromEntries(Object.entries(withMappedZoningCitations(sources)).map(([id, source]) =>
    [id, {...structuredClone(source), revision}]
  ))
  const questions = []
  function ask(source, code, text, reviewable = false, context = null) {
    const record = sources[source]
    const evidenceKey = JSON.stringify([parcelId, source, code, record?.url, record?.datasetOrSection,
      record?.status, record?.scope, record?.sourceDate, record?.effectiveVersion, record?.values, context])
    questions.push({source, code, text, reviewable, evidenceKey})
  }
  for (const id of mapSources) {
    const source = sources[id]
    const label = sourceLabels[id]
    if (!source || source.status === 'unavailable')
      ask(id, 'source-unavailable', 'Can Planning supply the '+label+' for this parcel? The official lookup was unavailable.')
    if (source?.status === 'timeout')
      ask(id, 'source-timeout', 'Can we retry the official '+label+' lookup or confirm the result with Planning? The request timed out.')
    if (source?.status === 'no-matches' && id !== 'special')
      ask(id, 'no-matches', 'Can Planning confirm the '+label+'? The official query returned zero matches.')
    if (source?.status === 'matched' && source.scope === 'unknown')
      ask(id, 'unknown-spatial-scope', 'Can Planning verify the boundary and spatial scope of the '+label+'?')
    if (source?.scope === 'centroid')
      ask(id, 'centroid-only', 'Can Planning check the '+label+' against the whole parcel? This lookup used only the centroid.')
    if (source?.status === 'matched' || source?.sourceDate || source?.status === 'no-matches') {
      // DataSF parcel timestamps can omit a timezone. Review those at date precision.
      const date = time(source.sourceDateBasis === 'record date' ? source.sourceDate?.slice(0,10) : source.sourceDate)
      if (!Number.isFinite(date) || date > now)
        ask(id, 'unknown-source-date', 'What is the publication or record date of the '+label+'?')
      else if (now - date > MAP_SOURCE_MAX_AGE_DAYS * day)
        ask(id, 'stale-source', 'Has the '+label+' changed since the source date? It exceeds the '+MAP_SOURCE_MAX_AGE_DAYS+'-day review threshold.')
    }
  }

  const [parcelZone] = sources.parcel?.values ?? []
  const zones = sources.zoning?.values ?? []
  const heights = sources.height?.values ?? []
  const overlays = sources.special?.values ?? []
  if (parcelZone && zones.some(zone => zone !== parcelZone))
    ask('zoning', 'zoning-mismatch', 'Which zoning applies to the proposed work? The parcel record says '+parcelZone+' and the map shows '+zones.join(', ')+'.')
  if (sources.parcel?.status === 'matched' && !parcelZone)
    ask('parcel', 'unknown-parcel-zone', 'What zoning is recorded for the selected parcel?')
  if (zones.length > 1)
    ask('zoning', 'multiple-zones', 'Which mapped zoning district covers the proposed work? Check split districts and edge contacts.')
  if (heights.length > 1 || heights.some(height => height.includes('/')))
    ask('height', 'compound-height', 'Which height and bulk district applies at the proposed footprint? Check the compound or multiple mapped labels.')
  if (overlays.length)
    ask('special', 'overlay-relevance', 'Which special-use districts apply to the proposed work, and what do their effective provisions require? Mapped intersections can touch an edge.', true, proposalScope)

  const rule = sources.rule
  const currentVersion = verifiedVersion(rule, now)
  if (rule?.status === 'archive')
    ask('rule', 'archive-rule', 'What current provision governs this work? The available reference is from an archive.')
  else if (rule?.status === 'timeout')
    ask('rule', 'source-timeout', 'Can we retrieve the official rule again or confirm it with Planning? The request timed out.')
  else if (!currentVersion)
    ask('rule', 'unverified-rule', 'What is the verified effective version of the controlling rule for this work?')

  let earlier = prior
  while (earlier && !verifiedVersion(earlier.sources.rule, now)) earlier = earlier.previous
  const priorVersion = earlier ? verifiedVersion(earlier.sources.rule, now) : null
  const changed = currentVersion && priorVersion && versionKey(currentVersion) !== versionKey(priorVersion)
  const ruleChange = changed
    ? {before:priorVersion, after:currentVersion, previousRevision:earlier.revision}
    : currentVersion && earlier?.ruleChange || null
  if (ruleChange)
    ask('rule', 'rule-version-changed', 'Does the decision still hold under '+ruleChange.after.version+'? It previously relied on '+ruleChange.before.version+'.', true, {...ruleChange,proposalScope})

  const observedZones = [...zones, parcelZone].filter(Boolean)
  const outsidePilot = observedZones.length > 0 && observedZones.every(zone => zone !== 'RH-1')
  if (outsidePilot)
    ask('zoning', 'outside-pilot', 'Where should this project be referred? The mapped district is outside the RH-1 residential pilot.')

  const recorded = structuredClone(dispositions)
  for (const question of questions) {
    const disposition = recorded.filter(entry => eligibleDisposition(entry, question, now))
      .sort((a,b) => time(a.reviewedAt) - time(b.reviewedAt)).at(-1)
    question.disposition = disposition ?? null
    question.open = !question.reviewable || disposition?.outcome !== 'reviewed' || time(disposition.expiresAt) <= now
  }
  const pilot = outsidePilot ? 'outside-pilot'
    : questions.some(q => q.open && ['parcel','zoning'].includes(q.source)) ? 'review-required' : 'residential-pilot'

  return {parcelId, revision, asOf, sources, pilot, questions, dispositions:recorded, ruleChange, previous:prior}
}

/** @param {import('./reconcile.mjs').EvidenceReport} report
 * @param {import('./reconcile.mjs').FindingInput} finding */
export function evaluateFinding(report, {dependsOn, residential = false}) {
  const dependencies = new Set(residential ? ['parcel','zoning',...dependsOn] : dependsOn)
  if (!dependencies.size || [...dependencies].some(id => !Object.hasOwn(sourceLabels, id)))
    throw new TypeError('Declare the finding’s evidence dependencies')
  const questions = report.questions.filter(q => dependencies.has(q.source) &&
    (q.code !== 'outside-pilot' || residential))
  const status = residential && report.pilot === 'outside-pilot' ? 'outside-pilot'
    : questions.some(q => q.open) ? 'review-required' : 'preliminary'
  return {status, revision:report.revision, sources:[...dependencies].flatMap(id =>
    report.sources[id] ? [report.sources[id]] : []), questions}
}
