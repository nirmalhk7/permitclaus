import { lookup } from './lookup.js'

export async function GET(request) {
  const params = request.nextUrl.searchParams
  const id = params.get('id')
  if (!id || !/^[A-Z0-9]+$/i.test(id)) return Response.json(null,{status:400})
  try {
    return Response.json(await lookup(id, params.get('details') === '1'))
  } catch {
    return Response.json(null,{status:503})
  }
}
