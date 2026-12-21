/** @typedef {import('./geometry.mjs').DepthRequest} DepthRequest */
/** @typedef {import('./geometry.mjs').DepthReceipt} DepthReceipt */

/**
 * A separate integer calculation with no dependency on the footprint or intersection code.
 * The caller owns evidence eligibility and verifies the echoed input and identity.
 * @param {DepthRequest} request
 * @returns {DepthReceipt}
 */
export function independentlyCheckDepth(request) {
  const { binding, houseRearIn, lotRearIn, requiredYardIn, proposedDepthIn } = request
  if (typeof binding !== 'string' || binding.length === 0 || binding.length > 64_000 ||
    ![houseRearIn, lotRearIn, requiredYardIn, proposedDepthIn].every(Number.isSafeInteger) ||
    proposedDepthIn <= 0 || requiredYardIn <= 0) throw new Error('Invalid depth verification request')
  const yardLine = BigInt(lotRearIn) - BigInt(requiredYardIn)
  const measuredClearance = yardLine - BigInt(houseRearIn)
  if (measuredClearance < 0n || measuredClearance > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Clearance outside integer range')
  }
  const extension = BigInt(proposedDepthIn)
  const conflicts = extension > measuredClearance
  return {
    binding, houseRearIn, lotRearIn, requiredYardIn, proposedDepthIn,
    yardLineIn: Number(yardLine),
    availableIn: Number(measuredClearance),
    overlapIn: conflicts ? Number(extension - measuredClearance) : 0,
    verdict: conflicts ? 'overlap' : 'depth-met'
  }
}
