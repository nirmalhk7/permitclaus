import {lookup as lookupLot} from '../api/lot/lookup.js'
import {boundaryFilter, guidance} from '../workshop/local.mjs'
import {reconcileEvidence} from './reconcile.mjs'

const datasets = {
  parcel:['acdm-wktn','Parcels – Active and Retired'],
  zoning:['3i4a-hu95','Zoning Map – Zoning Districts'],
  height:['h9wh-cg3m','Zoning Map – Height and Bulk Districts'],
  special:['rxfc-8aap','Zoning Map – Special Use Districts']
}
const isTimeout = error => error?.name === 'TimeoutError' || [408,504].includes(error?.status)
const strings = values => [...new Set(values.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))].sort()

async function readCity(url, signal) {
  const response = await fetch(url, {signal, cache:'no-store', redirect:'error'})
  if (!response.ok) throw Object.assign(new Error('DataSF unavailable'), {status:response.status})
  return response.json()
}

function cityQuery(id, params, signal) {
  return readCity('https://data.sf.gov/resource/'+id+'.json?'+new URLSearchParams(params), signal)
}

async function datasetDate(id, signal) {
  const deadline = AbortSignal.timeout(4000)
  const metadata = await readCity('https://data.sf.gov/api/views/'+id+'.json',
    signal ? AbortSignal.any([signal, deadline]) : deadline)
  return Number.isFinite(metadata.rowsUpdatedAt) && metadata.rowsUpdatedAt > 0
    ? new Date(metadata.rowsUpdatedAt*1000).toISOString() : null
}

function source(id, date, details) {
  const [dataset, label] = datasets[id]
  return {
    url:'https://data.sf.gov/d/'+dataset,
    datasetOrSection:label+' ('+dataset+')',
    sourceDate:date ?? null,
    sourceDateBasis:date ? 'dataset rows updated' : null,
    retrievedAt:null, scope:'unknown', status:'unavailable', values:[], ...details
  }
}

function mapSource(id, date, layer, getValue) {
  const values = layer?.rows ?? []
  const labels = strings(values.map(getValue))
  const invalid = values.some(value => !strings([getValue(value)]).length)
  return source(id, date, {
    queryUrl:layer?.url ?? undefined,
    retrievedAt:layer?.retrievedAt ?? null,
    scope:layer?.scope === 'boundary' ? 'parcel intersection' : layer?.scope ?? 'unknown',
    status:layer?.rows && !invalid ? labels.length ? 'matched' : 'no-matches'
      : layer?.timeout ? 'timeout' : 'unavailable',
    values:labels,
    references:values.filter(row => row?.url).map(row => ({
      label:getValue(row) || row.url, section:row.section ?? undefined, url:row.url
    }))
  })
}

/** @param {import('./load.mjs').ParcelEvidenceInput} input */
export async function loadParcelEvidence({
  parcelId, revision, signal, asOf, rule, prior, dispositions,
  lookup = lookupLot, query = cityQuery, readDatasetDate = datasetDate
}) {
  if (!/^[A-Z0-9]{6,12}$/i.test(parcelId)) throw new TypeError('Choose a San Francisco block and lot')
  const dates = Promise.all(Object.values(datasets).map(async ([id]) => {
    try {
      return await readDatasetDate(id, signal)
    } catch {
      return null
    }
  }))
  let lot, parcelStatus, retrievedAt
  try {
    lot = await lookup(parcelId, 'workshop', signal)
    retrievedAt = new Date().toISOString()
    parcelStatus = lot ? 'matched' : 'no-matches'
  } catch (error) {
    signal?.throwIfAborted()
    parcelStatus = isTimeout(error) ? 'timeout' : 'unavailable'
  }
  const packet = lot ? await guidance(lot, query, signal, {includePermits:false}) : null
  const [parcelDate, zoningDate, heightDate, specialDate] = await dates
  signal?.throwIfAborted()
  const recordDate = lot?.data_as_of ?? null
  const sources = {
    parcel:source('parcel', parcelDate, {
      ...(recordDate ? {sourceDate:recordDate, sourceDateBasis:'record date'} : {}),
      retrievedAt:retrievedAt ?? null, status:parcelStatus, values:strings([lot?.zoning_code]),
      scope:boundaryFilter(lot?.shape) ? 'parcel boundary'
        : [packet?.zones, packet?.height, packet?.special].some(layer => layer?.scope === 'centroid')
          ? 'centroid' : 'unknown'
    }),
    zoning:mapSource('zoning', zoningDate, packet?.zones, row => row?.zone),
    height:mapSource('height', heightDate, packet?.height, row => row),
    special:mapSource('special', specialDate, packet?.special, row => row?.name),
    rule:rule ?? {
      url:'https://sfplanning.org/zoning', datasetOrSection:'SF Planning zoning and code resources',
      sourceDate:null, sourceDateBasis:null, retrievedAt:null, scope:'proposed work',
      status:'unavailable', values:[]
    }
  }
  return reconcileEvidence({parcelId, revision, asOf:asOf ?? new Date().toISOString(), sources, prior, dispositions})
}
