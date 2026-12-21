'use server'

import { independentlyCheckDepth } from './arithmetic.mjs'

/** @type {import('./geometry.mjs').DepthVerifier} */
export async function verifyRearYardDepth(request) {
  return independentlyCheckDepth(request)
}
