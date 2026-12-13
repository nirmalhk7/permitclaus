import { dataSF } from '../data'
import { dimensions } from './dimensions'

export async function GET(request) {
  const params = request.nextUrl.searchParams
  const id = params.get('id')
  if (!id || !/^[A-Z0-9]+$/i.test(id)) return Response.json(null,{status:400})
  try {
    const [lot] = await dataSF('acdm-wktn', {
      blklot:id, active:true, $select:'shape,zoning_code,zoning_district,data_as_of'
    })
    if (!lot || params.get('details') !== '1') return Response.json(lot?.shape || null)
    return Response.json({...lot, boundsFeet:dimensions(lot.shape)})
  } catch {
    return Response.json(null,{status:503})
  }
}
