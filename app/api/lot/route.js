import { dataSF } from '../data'

export async function GET(request) {
  const id = request.nextUrl.searchParams.get('id')
  if (!id || !/^[A-Z0-9]+$/i.test(id)) return Response.json(null,{status:400})
  try {
    const [lot] = await dataSF('acdm-wktn', {blklot:id, active:true, $select:'shape'})
    return Response.json(lot?.shape || null)
  } catch {
    return Response.json(null,{status:503})
  }
}
