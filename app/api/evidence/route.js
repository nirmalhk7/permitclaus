import {search} from '../search/index.js'
import {loadParcelEvidence} from '../../evidence/load.mjs'

export async function GET(request) {
  const params = request.nextUrl.searchParams
  const address = params.get('address')
  const id = params.get('id')
  const revision = params.get('revision') ?? '1'
  const badRequest = () => Response.json({error:'Choose a San Francisco address and parcel.'}, {status:400})
  if (!address || address.length > 160 || !id || !/^\d+$/.test(id) ||
    !/^[A-Za-z0-9_-]{1,100}$/.test(revision)) return badRequest()
  const selected = search(address).find(row => row.exact && row.eas_baseid === id)
  if (!selected?.parcel_number) return badRequest()
  try {
    return Response.json(await loadParcelEvidence({parcelId:selected.parcel_number, revision, signal:request.signal}),
      {headers:{'Cache-Control':'no-store'}})
  } catch {
    return Response.json({error:'Parcel evidence is unavailable. Try again.'}, {status:503})
  }
}
