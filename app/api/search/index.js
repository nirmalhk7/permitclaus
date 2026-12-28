import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import path from 'node:path'

const suffixes = {
  STREET:'ST', AVENUE:'AVE', BOULEVARD:'BLVD', ROAD:'RD', LANE:'LN', COURT:'CT',
  PLACE:'PL', TERRACE:'TER', DRIVE:'DR', CIRCLE:'CIR', HIGHWAY:'HWY', WAY:'WAY',
  ALLEY:'ALY', PARKWAY:'PKWY', SQUARE:'SQ'
}

function parseAddress(value) {
  // Only consume recognized trailing fields. Unknown locations stay in the
  // query so they cannot silently resolve to a similarly named SF street.
  let street = value.toUpperCase().replace(/\./g,'').replace(/’/g,"'")
    .trim().replace(/\s+/g,' ').replace(/\s*,\s*/g,',').replace(/,$/,'')
    .replace(/[ ,](?:USA?|UNITED STATES(?: OF AMERICA)?)$/, '')
  const unitMarker = /(?:[ ,](?:APT|APARTMENT|UNIT|SUITE|STE)|#)$/
  let zip = street.match(/[ ,](\d{5})(?:-\d{4})?$/)
  // A trailing number after an explicit unit marker belongs to the unit.
  if (zip && unitMarker.test(street.slice(0,zip.index))) zip = null
  if (zip) street = street.slice(0,zip.index)

  street = street.replace(/[ ,](?:CA|CALIFORNIA)$/, '')
    .replace(/[ ,](?:SAN FRANCISCO|SF)$/, '')
    .replace(/(?:[ ,](?:APT|APARTMENT|UNIT|SUITE|STE) *#? *|[ ,]?# *)[A-Z0-9-]+$/, '')
    .trim()
  const term = street.replace(/^(\S+ .+? )([A-Z]+)( (?:NORTH|SOUTH|EAST|WEST|[NSEW]))?$/,
    (_, prefix, word, direction = '') => prefix + (suffixes[word] || word) + direction)
  return {term, zipCode:zip?.[1]}
}

function key(value) {
  return value.replace(/['’.-]/g,'').replace(/\b0([1-9](?:ST|ND|RD|TH))\b/g,'$1').replace(/\s/g,'')
}

// DataSF Enterprise Addressing System (3mea-di5p), December 13, 2026.
// Keep the snapshot on the server so each browser gets only its matches.
let index
function addresses() {
  if (index) return index
  const file = path.join(process.cwd(),'app/api/search/addresses.json.gz')
  const rows = JSON.parse(gunzipSync(readFileSync(file)).toString())
  index = new Map()
  for (const row of rows) {
    const number = row.address.split(' ')[0]
    if (!index.has(number)) index.set(number, [])
    index.get(number).push(row)
  }
  return index
}

export function search(query) {
  const {term, zipCode} = parseAddress(query)
  if (!term || term.includes(',') || term.length > 160) return []
  const prefix = key(term)
  const rows = addresses().get(term.split(' ')[0]) || []
  const matches = rows.filter(row =>
    (!zipCode || row.zip_code === zipCode) && key(row.address).startsWith(prefix)
  )
    .sort((a,b)=>a.address.length-b.address.length || a.address.localeCompare(b.address))
    .slice(0,6)
  return matches.map(row => ({
    ...row, exact: key(row.address) === prefix,
    address: row.address.toLowerCase().replace(/\b0([1-9](?:st|nd|rd|th))\b/g,'$1')
      .replace(/\b[a-z]/g, c=>c.toUpperCase()).replace(/\bOfarrell\b/,"O'Farrell")
  }))
}
