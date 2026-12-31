import { reconcileEvidence } from '../evidence/reconcile.mjs'
import { mappedZoningCitations } from '../evidence/mapped-citations.mjs'
import { safeRuleEvidence, supportedRule } from './reviewed-rule.mjs'
import { reviewScope } from './review-scope.mjs'
import { confirmsParcelScope, pilotExclusionAfterRefresh, retainedPilotExclusion } from './parcel-scope.mjs'

export const evidenceRevision = project => project.id+'-'+(project.revision+1)

function priorReport(project) {
  return project.evidence ? {...project.evidence,previous:null} : null
}

function revisionEvidence(project,sources,dispositions,asOf) {
  const report = reconcileEvidence({
    parcelId:project.parcel.blockLot, revision:evidenceRevision(project),
    asOf,sources,prior:priorReport(project),dispositions,proposalScope:reviewScope(project),
  })
  return {...project,revision:project.revision+1,evidence:report,pilotExclusion:retainedPilotExclusion(project)}
}

function material(report) {
  return JSON.stringify([
    Object.values(report.sources).map(source => [
      source.url,source.datasetOrSection,source.status,source.scope,source.values,
      source.sourceDate?.slice(0,10),source.sourceDateBasis,source.effectiveVersion,
    ]),
    mappedZoningCitations(report.sources.zoning),
    report.questions.map(question => [question.source,question.code,question.open]),
  ])
}

// Same-day publication corrections can leave the project revision unchanged.
function publicationVersions(versions, before, after) {
  const updated = Object.entries(after.sources).filter(([id,source])=>source.sourceDate !== before.sources[id]?.sourceDate)
  if (!updated.length) return versions
  const increments = updated.map(([id])=>[id,(versions?.[id] ?? 0)+1])
  return {...versions,...Object.fromEntries(increments)}
}

export function saveEvidence(project, incoming, asOf = new Date().toISOString()) {
  if (incoming.parcelId !== project.parcel.blockLot || incoming.revision !== evidenceRevision(project)) {
    throw new Error('Parcel evidence belongs to a different project revision. Reload and try again.')
  }
  const prior = project.evidence
  const active = currentEvidence(project,asOf)
  const sources = {...incoming.sources}
  if (active?.sources.rule?.effectiveVersion && !sources.rule?.effectiveVersion) sources.rule = prior.sources.rule
  const next = revisionEvidence(project,sources,prior?.dispositions ?? [],asOf)
  const pilotExclusion = pilotExclusionAfterRefresh(project,next.evidence)
  const sameEligibility = Boolean(next.pilotExclusion) === Boolean(pilotExclusion)
  if (active && sameEligibility && material(next.evidence) === material(active)) {
    const evidence = reconcileEvidence({...prior,revision:project.id+'-'+project.revision,sources,asOf,prior:prior.previous,proposalScope:reviewScope(project)})
    const sourceVersions = publicationVersions(project.sourceVersions,active,evidence)
    return {...project,evidence,sourceVersions,pilotExclusion:pilotExclusionAfterRefresh(project,evidence)}
  }
  if (project.parcelEvidencePending) {
    return {...next,pilotExclusion,parcelEvidencePending:!confirmsParcelScope(project.parcel,next.evidence)}
  }
  return {...next,pilotExclusion}
}

export function saveDisposition(project, disposition, asOf = new Date().toISOString()) {
  const evidence = currentEvidence(project,asOf)
  const question = evidence?.questions.find(item => item.evidenceKey === disposition.evidenceKey)
  if (!question?.reviewable || !disposition.reviewerRole || !disposition.rationale || disposition.expiresAt <= asOf) {
    throw new Error('Choose a reviewable question, a reviewer role, rationale and future expiry.')
  }
  const recorded = {...disposition,projectRevision:project.revision}
  return revisionEvidence(project,project.evidence.sources,[...evidence.dispositions,recorded],asOf)
}

export function currentEvidence(project, asOf = new Date().toISOString()) {
  const report = project.evidence
  if (!report || project.parcelEvidencePending) return null
  const safe = safeRuleEvidence(report)
  return reconcileEvidence({...safe,prior:safe.previous,asOf,proposalScope:reviewScope(project)})
}

export function saveYardRule(project, rule, asOf = new Date().toISOString()) {
  const evidence = project.evidence
  if (!evidence || evidence.parcelId !== project.parcel.blockLot || evidence.revision !== project.id+'-'+project.revision) throw new Error('Load current evidence for this parcel and project revision before recording a controlling rule.')
  // This exact section is the only reviewed source supported by this narrow exercise.
  // The professional's review and rationale remain necessary; the URL does not establish applicability.
  const reviewedSection = supportedRule(rule.sourceUrl,rule.sourceLabel)
  if (!reviewedSection || !/^(?:§|section|sec\.?)\s*134$/i.test(rule.sourceLabel.trim()) || !rule.version.trim() ||
      !rule.controllingText.trim() || !rule.reviewer.trim() || !rule.rationale.trim()) {
    throw new Error('Provide the reviewed SF Planning Code § 134 source, version, text, professional role and applicability rationale.')
  }
  const date = new Date(rule.effectiveDate)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.effectiveDate) || !Number.isFinite(date.valueOf()) ||
      date.toISOString().slice(0,10) !== rule.effectiveDate || rule.effectiveDate > asOf.slice(0,10)) {
    throw new Error('Enter the effective date of the applicable rule.')
  }
  return revisionEvidence(project,{...evidence.sources,rule:{
    url:rule.sourceUrl,datasetOrSection:rule.sourceLabel,scope:'reviewed rear-yard constraint',
    status:'matched',values:[],sourceDate:null,retrievedAt:null,
    effectiveVersion:{version:rule.version,effectiveDate:rule.effectiveDate},
  }},evidence.dispositions,asOf)
}
