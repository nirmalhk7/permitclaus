import { dataSF } from '../data'

export async function GET(request) {
  const params = request.nextUrl.searchParams
  const lat = Number(params.get('lat'))
  const lon = Number(params.get('lon'))
  if (!(lat > 37.68 && lat < 37.87 && lon > -122.54 && lon < -122.34)) {
    return Response.json([], {status:400})
  }
  try {
    const buildings = await dataSF('ynuv-fyni', {
      $select:'shape,hgt_median_m,mblr',
      $where:`within_circle(shape,${lat},${lon},375)`,
      $limit:2000
    })
    return Response.json(buildings.filter(b=>b.shape && Number(b.hgt_median_m)>0))
  } catch {
    return Response.json([], {status:503})
  }
}
