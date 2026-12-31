import { readFilings } from './load.mjs'

export async function GET(request) {
  const params = request.nextUrl.searchParams
  const block = params.get('block')
  const lot = params.get('lot')
  if (![block,lot].every(value=>value && /^[a-z0-9]{1,12}$/i.test(value))) return Response.json(null,{status:400})
  try {
    return Response.json(await readFilings({block,lot}),{headers:{'Cache-Control':'no-store'}})
  } catch {
    return Response.json(null,{status:503})
  }
}
