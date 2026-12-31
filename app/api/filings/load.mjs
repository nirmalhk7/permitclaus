import { permittedFields, projection } from '../../projects/filings.mjs'

export async function readFilings({block,lot},request = fetch) {
  const url = new URL('https://data.sf.gov/resource/i98e-djp9.json')
  url.search = new URLSearchParams({block,lot,$select:projection,$limit:'21',$order:'filed_date DESC,record_id ASC'}).toString()
  const response = await request(url,{cache:'no-store',signal:AbortSignal.timeout(9500)})
  if (!response.ok) throw new Error('Permit records unavailable')
  const rows = await response.json()
  if (!Array.isArray(rows)) throw new Error('Unexpected permit data')
  return rows.map(permittedFields)
}
