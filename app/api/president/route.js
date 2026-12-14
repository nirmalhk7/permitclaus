import { hostedWorkshop } from '../../../workshop/lib/hosted.mjs'
import { workshop } from '../../workshop/request.mjs'

export const maxDuration = 300

export function POST(request) {
  return workshop(request,false,hostedWorkshop)
}
