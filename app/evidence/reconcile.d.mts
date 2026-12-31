export type SourceId = 'parcel' | 'zoning' | 'height' | 'special' | 'rule'
export type EffectiveVersion = {version: string; effectiveDate: string}
export type SourceEvidence = {
  url: string
  queryUrl?: string
  datasetOrSection: string
  sourceDate: string | null
  sourceDateBasis: 'record date' | 'dataset rows updated' | 'document date' | null
  retrievedAt: string | null
  scope: 'parcel boundary' | 'parcel intersection' | 'centroid' | 'proposed work' | 'unknown'
  status: 'matched' | 'no-matches' | 'timeout' | 'unavailable' | 'archive'
  values: string[]
  effectiveVersion?: EffectiveVersion
  references?: {label: string; section?: string; url: string}[]
}
export type Disposition = {
  evidenceKey: string
  outcome: 'reviewed' | 'refer-to-planning'
  reviewerRole: string
  rationale: string
  reviewedAt: string
  expiresAt: string
  projectRevision?: number
}
export type ReviewQuestion = {
  source: SourceId
  code: string
  text: string
  reviewable: boolean
  evidenceKey: string
  disposition: Disposition | null
  open: boolean
}
export type ReconcileInput = {
  parcelId: string
  revision: string
  asOf: string
  sources: Partial<Record<SourceId, SourceEvidence>>
  prior?: EvidenceReport | null
  dispositions?: Disposition[]
  proposalScope?: string | null
}
export type EvidenceReport = {
  parcelId: string
  revision: string
  asOf: string
  sources: Partial<Record<SourceId, SourceEvidence & {revision: string}>>
  pilot: 'outside-pilot' | 'review-required' | 'residential-pilot'
  questions: ReviewQuestion[]
  dispositions: Disposition[]
  ruleChange: {before: EffectiveVersion; after: EffectiveVersion; previousRevision: string} | null
  previous: EvidenceReport | null
}
export type FindingInput = {dependsOn: readonly SourceId[]; residential?: boolean}
export function reconcileEvidence(input: ReconcileInput): EvidenceReport
export function evaluateFinding(report: EvidenceReport, finding: FindingInput): {
  status: 'outside-pilot' | 'review-required' | 'preliminary'
  revision: string
  sources: (SourceEvidence & {revision: string})[]
  questions: ReviewQuestion[]
}
export const MAP_SOURCE_MAX_AGE_DAYS: number
