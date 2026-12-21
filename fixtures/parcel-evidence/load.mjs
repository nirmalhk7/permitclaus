import {readFileSync} from 'node:fs'
import {loadParcelEvidence} from '../../app/evidence/load.mjs'

const capture = JSON.parse(readFileSync(new URL('./public-polygons.json', import.meta.url)))
export const addresses = {
  '514 Goettingen St':'6052001B',
  '315 Edna St':'3141007',
  '425 Brannan St':'3787033',
  '400 Van Ness Ave':'0787001'
}
export const captureDate = capture.retrievedAt
export function fixtureEvidence(parcelId, {variant, ...options} = {}) {
  const {lot, rows} = capture.records[parcelId]
  return loadParcelEvidence({
    parcelId, revision:'fixture-1', asOf:captureDate,
    lookup:async () => ({
      ...lot,
      ...(variant === 'mismatch' && {zoning_code:'RH-2'}),
      ...(variant === 'centroid' && {shape:undefined})
    }),
    query:async (id, params) => {
      const expected = variant === 'centroid' ? 'POINT' : 'MULTIPOLYGON'
      if (!params.$where.includes(expected+'(') || !Object.hasOwn(rows,id))
        throw new Error('Unexpected fixture query for '+id)
      if (variant === 'timeout' && id === 'rxfc-8aap') throw new DOMException('Fixture timeout','TimeoutError')
      if (variant === 'zero' && id === 'rxfc-8aap') return []
      return rows[id]
    },
    readDatasetDate:async id => variant === 'stale' && id === 'h9wh-cg3m'
      ? '2025-01-01T00:00:00Z' : new Date(capture.metadata[id]*1000).toISOString(),
    ...options
  })
}
