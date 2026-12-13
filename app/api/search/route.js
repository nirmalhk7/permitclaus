import { search } from './index.js'

export function GET(request) {
  return Response.json(search(request.nextUrl.searchParams.get('q') || ''))
}
