import { workshop } from '../../workshop/request.mjs'

export function POST(request) {
  return workshop(request,false)
}
