/** @type {import('./geometry.mjs').RearYardCase} */
export const measuredExample = {
  kind: 'synthetic',
  parcelId: 'Synthetic rectangular lot',
  evidenceRevision: 'fixture-r1',
  zones: ['RH-1'],
  overlays: { status: 'resolved', evidenceRef: 'Synthetic case assumes cleared overlay review.' },
  site: {
    geometryKind: 'polygon',
    lotType: 'interior',
    units: 'survey-local-inches',
    parcelRingIn: [[0, 0], [300, 0], [300, 1200], [0, 1200], [0, 0]],
    orientation: { frontEdgeIn: [[0, 0], [300, 0]], rearEdgeIn: [[0, 1200], [300, 1200]], evidenceRef: 'Synthetic measured plan' },
    house: { minX: 36, maxX: 264, minY: 200, maxY: 780 },
    otherStructures: [],
    structuresVerified: true,
    measurementRef: 'Synthetic measured plan'
  },
  rule: {
    requiredYardIn: 300,
    sourceUrl: 'https://sfplanning.org/zoning',
    sourceLabel: 'SF Planning zoning reference',
    controllingText: 'Example assumption of a 300-inch rear yard measured inward from the rear lot line.',
    version: 'fixture-v1',
    effectiveDate: '2026-01-01',
    reviewer: 'Synthetic reviewer',
    rationale: 'The assumed yard line is at 900 inches and the house rear wall is at 780 inches.'
  },
  original: { leftIn: 60, widthIn: 96, depthIn: 144, stories: 1, revision: 'original-r1' },
  nextReviewer: 'Project architect or qualified planning reviewer'
}

/** @type {import('./geometry.mjs').RearYardCase} */
export const unresolvedOverlayExample = {
  ...measuredExample,
  parcelId: '3141007 (unresolved overlay fixture)',
  evidenceRevision: 'overlay-fixture-r1',
  overlays: { status: 'unresolved', evidenceRef: 'Issue #5 review case' },
  rule: null,
  site: {
    ...measuredExample.site, geometryKind: 'missing', parcelRingIn: null,
    orientation: null, measurementRef: '', house: null, otherStructures: null, structuresVerified: false
  }
}
