import type {Disposition, EvidenceReport, SourceEvidence} from './reconcile.mjs'

export type ParcelEvidenceInput = {
  parcelId: string
  revision: string
  signal?: AbortSignal
  asOf?: string
  rule?: SourceEvidence
  prior?: EvidenceReport
  dispositions?: Disposition[]
  lookup?: (parcelId: string, details: 'workshop', signal?: AbortSignal) => Promise<{
    shape?: unknown
    zoning_code?: string
    data_as_of?: string
    centroid_longitude?: string | number
    centroid_latitude?: string | number
  } | null>
  query?: (dataset: string, params: Record<string, string>, signal: AbortSignal) => Promise<unknown[]>
  readDatasetDate?: (dataset: string, signal?: AbortSignal) => Promise<string | null>
}
export function loadParcelEvidence(input: ParcelEvidenceInput): Promise<EvidenceReport>
