import { createYardCase } from './yard.mjs'
import { assessmentDay } from './conditions.mjs'
import { assessRearYard } from '../rear-yard/geometry.mjs'
import { compareVerification } from '../rear-yard/geometry.mjs'
import { independentlyCheckDepth } from '../rear-yard/arithmetic.mjs'

function initialQuestion(project, evidence, base) {
  if (!project.parcel?.geometry) return {...base, fact:'Confirm the parcel boundary and front and rear edges; a point alone cannot establish the available yard.', status:'open'}
  if (!evidence || evidence.parcelId !== project.parcel.blockLot) return {...base, role:'Permit coordinator', source:'SF Property Information Map and current Planning records', fact:'Obtain current evidence for this exact parcel, including the applicable zoning and overlays.', status:'open'}
  const open = evidence.questions?.find(question => question.open)
  if (open) {
    const source = evidence.sources?.[open.source]
    const reference = source ? [source.datasetOrSection,source.url,source.sourceDate || 'source date unknown'].filter(Boolean).join(' · ') : 'Official source missing; confirm with SF Planning'
    return {...base, role:'Permit coordinator and SF Planning', source:reference, fact:open.text, status:'open'}
  }
  return null
}

// A review prompt, never a permit determination. Recomputed from the active revision.
export function nextEvidence(project, evidence, range = null, day = assessmentDay()) {
  const base = { revision:project.revision, role:'Architect and surveyor', source:'Measured site survey and the current SF Planning provision', dependency:'Rear-addition depth and option comparison' }
  const initial = initialQuestion(project,evidence,base)
  if (initial) return initial
  const yard = createYardCase(project,evidence,day)
  if (!yard) return {...base, fact:'Obtain a measured survey and identify the rear edge, existing structures, and proposed addition depth.', status:'open'}
  const plan = assessRearYard(yard,yard.original)
  if (plan.status !== 'ready') return {...base, fact:plan.status === 'withheld' ? plan.missing[0] || 'Verify the applicable rear-yard evidence.' : plan.reason, status:'open'}
  let verdict
  try { verdict = compareVerification(plan,independentlyCheckDepth(plan.request)) } catch { verdict = null }
  if (!verdict) return {...base, fact:'Resolve the independent depth-check disagreement before comparing options.', status:'open'}
  const integers = range && Number.isSafeInteger(range.min) && Number.isSafeInteger(range.max)
  const validRange = integers && range.min >= 0 && range.min <= range.max
  const crossing = validRange && range.min < plan.request.proposedDepthIn && range.max >= plan.request.proposedDepthIn
  const rangeNote = crossing ? ' The entered available-depth range crosses the proposed depth.' : validRange ? ' The entered range does not cross the proposed depth; it still requires professional confirmation.' : ' No survey uncertainty range has been recorded.'
  return {...base, source:yard.rule.sourceLabel+' · '+yard.rule.effectiveDate+' · '+yard.site.measurementRef,
    fact:'Confirm the survey uncertainty around '+plan.availableIn+' in available and '+plan.request.proposedDepthIn+' in proposed. A range crossing the reviewed line could change the option comparison.'+rangeNote,
    dependency:'Addition depth: '+(verdict === 'overlap' ? plan.overlapIn+' in overlap' : 'depth condition met only')+'; other controls remain unverified', status:'open'}
}
