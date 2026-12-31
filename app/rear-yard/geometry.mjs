/** @typedef {readonly [number, number]} InchPoint */
/** @typedef {{ minX: number, maxX: number, minY: number, maxY: number }} InchRect */
/**
 * @typedef {Object} RearYardSite
 * @property {'polygon'|'point'|'missing'} geometryKind
 * @property {'interior'|'corner'|'unknown'} lotType
 * @property {'survey-local-inches'} units
 * @property {readonly InchPoint[] | null} parcelRingIn A measured exterior ring, with optional closure.
 * @property {{ frontEdgeIn: readonly [InchPoint, InchPoint], rearEdgeIn: readonly [InchPoint, InchPoint], evidenceRef: string } | null} orientation
 * @property {InchRect | null} house One verified house footprint.
 * @property {readonly InchRect[] | null} otherStructures Measured footprints, or null if the inventory is incomplete.
 * @property {boolean} structuresVerified
 * @property {boolean} [measurementConflict] The site measurements disagree with the reviewed survey.
 * @property {string} measurementRef
 */
/**
 * @typedef {Object} ReviewedYardRule
 * @property {number} requiredYardIn Distance inward from the entire reviewed rear edge.
 * @property {string} sourceUrl
 * @property {string} sourceLabel
 * @property {string} controllingText
 * @property {string} version
 * @property {string} effectiveDate ISO calendar date of the applicable version.
 * @property {string} reviewer
 * @property {string} rationale
 */
/** @typedef {{ leftIn: number, widthIn: number, depthIn: number, stories: 1, revision: string }} RearYardProposal */
/**
 * @typedef {Object} RearYardCase
 * @property {'reviewed'|'synthetic'} kind
 * @property {string} parcelId
 * @property {string} evidenceRevision Immutable revision of the reviewed case, including all evidence dispositions.
 * @property {readonly string[]} zones
 * @property {{status: 'resolved'|'unresolved', evidenceRef: string} | null} overlays
 * @property {RearYardSite} site Coordinates increase toward the rear on the Y axis.
 * @property {ReviewedYardRule | null} rule
 * @property {RearYardProposal} original
 * @property {string} nextReviewer
 */
/** @typedef {{binding: string, houseRearIn: number, lotRearIn: number, requiredYardIn: number, proposedDepthIn: number}} DepthRequest */
/** @typedef {DepthRequest & {yardLineIn: number, availableIn: number, overlapIn: number, verdict: 'depth-met' | 'overlap'}} DepthReceipt */
/** @typedef {(request: DepthRequest) => Promise<DepthReceipt>} DepthVerifier */
/** @typedef {{ status: 'withheld', missing: string[] }} Withheld */
/** @typedef {{ status: 'invalid-proposal', reason: string }} InvalidProposal */
/**
 * @typedef {Object} ReadyGeometry
 * @property {'ready'} status
 * @property {InchRect} lot
 * @property {InchRect} house
 * @property {readonly InchRect[]} otherStructures
 * @property {InchRect} requiredYard
 * @property {InchRect | null} remainingStrip
 * @property {InchRect} footprint
 * @property {InchRect | null} overlap
 * @property {number} availableIn
 * @property {number} overlapIn
 * @property {number} footprintSqIn
 * @property {DepthRequest} request
 */
/** @typedef {Withheld | InvalidProposal | ReadyGeometry} RearYardAssessment */

export const maxMeasuredIn = 1_000_000
/** @param {unknown} value @returns {value is number} */
const isInch = value => typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= maxMeasuredIn
/** @param {unknown} value @returns {value is string} */
const isFilled = value => typeof value === 'string' && Boolean(value.trim())
/** @param {unknown} point @returns {point is InchPoint} */
const isPoint = point => Array.isArray(point) && point.length === 2 && point.every(isInch)
/** @param {InchPoint} a @param {InchPoint} b */
const samePoint = (a, b) => a[0] === b[0] && a[1] === b[1]

/** @param {unknown} ring @returns {InchRect | null} */
function boundsOfRectangularRing(ring) {
  if (!Array.isArray(ring) || ![4, 5].includes(ring.length) || !ring.every(isPoint)) return null
  if (ring.length === 5 && !samePoint(ring[0], ring[4])) return null
  const corners = ring.slice(0, 4)
  if (new Set(corners.map(point => point.join(','))).size !== 4) return null
  const xs = [...new Set(corners.map(point => point[0]))].sort((a, b) => a - b)
  const ys = [...new Set(corners.map(point => point[1]))].sort((a, b) => a - b)
  if (xs.length !== 2 || ys.length !== 2) return null
  if (corners.some((point, i) => {
    const next = corners[(i + 1) % 4]
    return point[0] !== next[0] && point[1] !== next[1]
  })) return null
  return { minX: xs[0], maxX: xs[1], minY: ys[0], maxY: ys[1] }
}

/** @param {unknown} edge @param {InchRect} lot @param {number} y */
function matchesEdge(edge, lot, y) {
  return Array.isArray(edge) && edge.length === 2 && edge.every(isPoint) &&
    edge.every(point => point[1] === y) &&
    Math.min(edge[0][0], edge[1][0]) === lot.minX &&
    Math.max(edge[0][0], edge[1][0]) === lot.maxX
}

/** @param {InchRect | null | undefined} rect @returns {rect is InchRect} */
function isRect(rect) {
  return rect != null && [rect.minX, rect.maxX, rect.minY, rect.maxY].every(isInch) &&
    rect.minX < rect.maxX && rect.minY < rect.maxY
}

/** @param {InchRect} inner @param {InchRect} outer */
function within(inner, outer) {
  return inner.minX >= outer.minX && inner.maxX <= outer.maxX &&
    inner.minY >= outer.minY && inner.maxY <= outer.maxY
}

/** @param {InchRect} a @param {InchRect} b */
function touches(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
}

/** @param {InchRect} a @param {InchRect} b */
function hasPositiveAreaOverlap(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
}

/** @param {unknown} value */
function isEffectiveDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

/** @param {unknown} value */
function hasSourceUrl(value) {
  if (!isFilled(value)) return false
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

/** @param {RearYardCase} reviewCase @param {RearYardProposal} proposal @returns {RearYardAssessment} */
export function assessRearYard(reviewCase, proposal) {
  const { site, rule, overlays, zones, parcelId, evidenceRevision, kind } = reviewCase
  const lot = site?.geometryKind === 'polygon' && site.units === 'survey-local-inches'
    ? boundsOfRectangularRing(site.parcelRingIn) : null
  const house = site?.house
  const otherStructures = site?.otherStructures
  const missing = []
  if (!isFilled(parcelId) || !isFilled(evidenceRevision) || !['reviewed', 'synthetic'].includes(kind)) {
    missing.push('Bind the review to one parcel and evidence revision.')
  }
  if (!Array.isArray(zones) || zones.length !== 1 || zones[0] !== 'RH-1') {
    missing.push('Confirm the parcel is entirely within one RH-1 zoning district.')
  }
  if (site?.lotType !== 'interior') missing.push('Confirm this is an interior lot.')
  if (!lot || !isFilled(site?.measurementRef)) {
    missing.push('Obtain a measured rectangular parcel polygon in local inches and cite its source.')
  }
  const orientation = site?.orientation
  if (!lot || !orientation || !isFilled(orientation.evidenceRef) ||
    !matchesEdge(orientation.frontEdgeIn, lot, lot.minY) || !matchesEdge(orientation.rearEdgeIn, lot, lot.maxY)) {
    missing.push('Have the reviewer identify the front and rear edges on the measured parcel.')
  }
  if (site?.measurementConflict === true) missing.push('Reconcile measured house dimensions between existing conditions and the reviewed yard survey before using this geometry.')
  if (site?.structuresVerified !== true || !isRect(house) || (lot && !within(house, lot)) ||
    !Array.isArray(otherStructures) || otherStructures.some(rect => !isRect(rect) ||
      (lot && !within(rect, lot)) || hasPositiveAreaOverlap(rect, house))) {
    missing.push('Verify the house footprint and the location or absence of other structures.')
  }
  if (overlays?.status !== 'resolved' || !isFilled(overlays.evidenceRef)) {
    missing.push('Resolve the zoning and overlay evidence for this parcel.')
  }
  if (!rule || !isInch(rule.requiredYardIn) || rule.requiredYardIn <= 0 ||
    !isEffectiveDate(rule.effectiveDate) || !hasSourceUrl(rule.sourceUrl) ||
    ![rule.sourceLabel, rule.controllingText, rule.version, rule.reviewer, rule.rationale].every(isFilled)) {
    missing.push('Record the controlling rear-yard text, effective version, measured limit, reviewer and rationale.')
  }
  if (missing.length || !lot || !house || !otherStructures || !rule) return { status: 'withheld', missing }

  const yardLineIn = lot.maxY - rule.requiredYardIn
  if (yardLineIn < house.maxY) {
    return { status: 'withheld', missing: ['Review the existing house and any applicable exception at the entered yard line.'] }
  }
  if (!proposal || proposal.stories !== 1 || !isFilled(proposal.revision) ||
    ![proposal.leftIn, proposal.widthIn, proposal.depthIn].every(isInch) ||
    proposal.widthIn <= 0 || proposal.depthIn <= 0) {
    return { status: 'invalid-proposal', reason: 'Enter a one-story rectangle with a positive whole-inch width and depth.' }
  }

  const footprint = {
    minX: proposal.leftIn,
    maxX: proposal.leftIn + proposal.widthIn,
    minY: house.maxY,
    maxY: house.maxY + proposal.depthIn
  }
  if (!within(footprint, lot)) {
    return { status: 'invalid-proposal', reason: 'The extension extends outside the measured parcel.' }
  }
  if (footprint.minX < house.minX || footprint.maxX > house.maxX) {
    return { status: 'invalid-proposal', reason: 'The extension must attach along the verified rear wall.' }
  }
  if (otherStructures.some(rect => touches(footprint, rect))) {
    return { status: 'invalid-proposal', reason: 'The extension intersects or touches another measured structure.' }
  }

  const availableIn = yardLineIn - house.maxY
  const overlapIn = Math.max(0, footprint.maxY - yardLineIn)
  const requiredYard = { ...lot, minY: yardLineIn }
  const remainingStrip = availableIn > 0 ? { ...footprint, maxY: yardLineIn } : null
  const overlap = overlapIn > 0 ? { ...footprint, minY: yardLineIn } : null
  // An ordered snapshot binds the receipt to the complete reviewed case and submitted design.
  const binding = JSON.stringify({
    parcelId, evidenceRevision, kind, zones, overlays, site, rule,
    proposal: {
      revision: proposal.revision, leftIn: proposal.leftIn, widthIn: proposal.widthIn,
      depthIn: proposal.depthIn, stories: proposal.stories
    }
  })
  return {
    status: 'ready', lot, house, otherStructures, requiredYard, remainingStrip, footprint, overlap,
    availableIn, overlapIn, footprintSqIn: proposal.widthIn * proposal.depthIn,
    request: { binding, houseRearIn: house.maxY, lotRearIn: lot.maxY, requiredYardIn: rule.requiredYardIn, proposedDepthIn: proposal.depthIn }
  }
}

/** @param {RearYardAssessment} geometry @param {DepthReceipt | null} receipt @returns {DepthReceipt['verdict'] | null} */
export function compareVerification(geometry, receipt) {
  if (geometry.status !== 'ready' || !receipt) return null
  const { binding, houseRearIn, lotRearIn, requiredYardIn, proposedDepthIn } = geometry.request
  const expected = geometry.overlapIn ? 'overlap' : 'depth-met'
  if (receipt.binding !== binding || receipt.houseRearIn !== houseRearIn ||
    receipt.lotRearIn !== lotRearIn || receipt.requiredYardIn !== requiredYardIn ||
    receipt.yardLineIn !== geometry.requiredYard.minY || receipt.proposedDepthIn !== proposedDepthIn ||
    receipt.availableIn !== geometry.availableIn || receipt.overlapIn !== geometry.overlapIn ||
    receipt.verdict !== expected) return null
  return expected
}
