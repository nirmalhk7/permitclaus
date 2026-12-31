// Recognize the public SF Planning Code locator and its optional section anchor.
// A matching format says nothing about which provision applies to the parcel.
const locator = /^https:\/\/codelibrary\.amlegal\.com(?::443)?\/codes\/san_francisco\/latest\/sf_planning\/0-0-0-\d{1,12}(?:#rid-0-0-0-\d{1,12})?$/
const district = /^[A-Z0-9][A-Z0-9(). /-]{0,39}$/
const sectionNumber = /^\d{1,6}(?:\.\d{1,6}){0,3}[A-Z]?$/
const text = value => typeof value === 'string' ? value.trim() : ''
const districtLabel = value => text(value).replace(/\s+/g,' ').toUpperCase()

function readCitation(reference, mappedLabels) {
  const label = districtLabel(reference?.label)
  if (!district.test(label) || !mappedLabels.has(label)) return null
  const url = text(reference?.url)
  if (!locator.test(url)) return null
  const section = text(reference?.section).replace(/^§\s*/u,'').toUpperCase()
  if (section && !sectionNumber.test(section)) return null
  return {label,section:section || undefined,url:new URL(url).href}
}

export function mappedZoningCitations(source) {
  if (source?.status !== 'matched' || !Array.isArray(source.references)) return []
  const values = Array.isArray(source.values) ? source.values : []
  const mappedLabels = new Set(values.map(districtLabel))
  const citations = new Map()
  for (const reference of source.references) {
    const citation = readCitation(reference,mappedLabels)
    if (citation) citations.set(JSON.stringify(citation),citation)
  }
  return [...citations.keys()].sort().map(key => citations.get(key))
}

export function mappedCitationLabel({label,section}) {
  return section ? label+' · §'+section : label
}

export function withMappedZoningCitations(sources) {
  const {zoning} = sources
  if (!zoning) return sources
  return {...sources,zoning:{...zoning,references:mappedZoningCitations(zoning)}}
}
