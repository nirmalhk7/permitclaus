import { assessConditions, assessmentDay, currentCondition, siteMeasurement } from './conditions.mjs'
import { assessRearYard } from '../rear-yard/geometry.mjs'
import { createYardCase } from './yard.mjs'

export const optionNames = {conversion:'Attached garage conversion', addition:'One-story rear addition'}
export const optionFields = {
  conversionNet:'Estimated conversion net gain (ft²)',
  additionFootprint:'Proposed addition footprint (ft²)',
  additionNet:'Estimated addition net gain (ft²)',
}

export function currentChoice(project, day = assessmentDay()) {
  const choice = project.options?.choice
  if (!choice || choice.revision !== project.revision) return null
  const limit = garageAreaLimit(project.conditions?.facts,day)
  if (choice.option === 'conversion' && conversionAreaError(project.options.estimates?.conversionNet, limit)) return null
  return choice
}

function yardFootprintKey(yard) {
  return yard ? JSON.stringify([yard.additionLeft, yard.additionWidth, yard.additionDepth]) : null
}

export function needsAdditionRectangleReview(project) {
  return project.options?.estimates?.additionRectangle !== yardFootprintKey(project.rearYard)
}

function additionRectangleForSave(project, confirmed) {
  const previous = project.options?.estimates
  if (previous?.additionFootprint != null && confirmed !== true) return previous.additionRectangle ?? null
  return yardFootprintKey(project.rearYard)
}

export function footprintEvidence(project) {
  const yard = project.rearYard
  const estimates = project.options?.estimates
  const footprint = estimates?.additionFootprint
  const plans = 'Modeled plan: '+(yard?.planReference || 'Unknown')+'. Estimated plan: '+(estimates?.additionPlanReference || 'Unknown')+'.'
  if (!yard || footprint == null) return plans+' Record the modeled rectangle and proposed footprint to compare their areas.'
  const rectangle = yard.additionWidth * yard.additionDepth / 144
  const format = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2})
  const areas = 'Modeled rectangle: '+format.format(rectangle)+' ft². Proposed footprint: '+format.format(footprint)+' ft².'
  if (Math.round(rectangle * 100) !== Math.round(footprint * 100)) {
    return areas+' Areas differ. '+plans+' Ask the architect to reconcile the designs before using this comparison.'
  }
  if (!yard.planReference || !estimates.additionPlanReference) {
    return areas+' Plan reference missing. '+plans+' Record the same plan sheet and revision for both.'
  }
  if (yard.planReference !== estimates.additionPlanReference || needsAdditionRectangleReview(project)) {
    return areas+' Plan evidence needs review. '+plans+' Confirm the footprint against the current rectangle, plan sheet and revision.'
  }
  return areas+' Areas agree to 0.01 ft² on '+yard.planReference+'.'
}

export function saveOptions(project, input, day = assessmentDay()) {
  if (assessConditions(project.conditions?.facts,day).manual) throw new Error('This property needs a separate professional review.')
  const estimates = Object.fromEntries(Object.entries(optionFields).map(([key,label]) => {
    const text = String(input[key] ?? '').trim()
    if (!text) return [key,null]
    const value = Number(text)
    if (!/^\d+(?:\.\d+)?$/.test(text) || !Number.isFinite(value) || value <= 0 ||
        value > Number.MAX_SAFE_INTEGER) throw new Error(label + ' needs a positive area.')
    return [key,value]
  }))
  if (estimates.additionFootprint !== null && estimates.additionNet > estimates.additionFootprint) {
    throw new Error('One-story net gain must fit within the proposed footprint.')
  }
  const conversionError = conversionAreaError(estimates.conversionNet, garageAreaLimit(project.conditions?.facts,day))
  if (conversionError) throw new Error(conversionError)
  estimates.additionPlanReference = String(input.additionPlanReference ?? '').trim().slice(0, 200)
  estimates.additionRectangle = additionRectangleForSave(project,input.confirmAddition)
  const revision = project.revision + 1
  const reason = String(input.reason ?? '').trim()
  if (input.selected && (!Object.hasOwn(optionNames,input.selected) || !reason)) throw new Error('Choose an option and record why.')
  const choice = input.selected ? {option:input.selected,reason:reason.slice(0,500),revision} : null
  return {...project, revision, options:{estimates,choice}}
}

const areaFormatter = new Intl.NumberFormat('en-US', {maximumSignificantDigits: 16})
const area = value => areaFormatter.format(value) + ' ft²'

function garageAreaLimit(facts,day) {
  const net = siteMeasurement(facts?.garageNet,day)
  if (net !== null) return {value:net,kind:'net'}
  return {value:siteMeasurement(facts?.garageGross,day),kind:'gross'}
}

function conversionAreaError(estimate, limit) {
  return limit.value !== null && estimate > limit.value
    ? 'Conversion net gain exceeds the measured garage '+limit.kind+' area of '+area(limit.value)+'.'
    : null
}

function garageAreaEvidence(limit) {
  if (limit.kind === 'net') return 'Recorded garage net usable area '+area(limit.value)+'.'
  const unknown = 'Measured garage net area unavailable.'
  if (limit.value === null) return unknown
  return unknown+' Measured garage gross area '+area(limit.value)+' is an upper bound.'
}

export function decisionChecks(project, evidence, options, day = assessmentDay()) {
  const [conversion, addition] = options ?? compareOptions(project,day)
  if (!conversion) return []
  const target = project.goal.area
  const garage = siteMeasurement(project.conditions?.facts?.garageNet,day)
  const checks = []
  if (garage !== null && garage < target) {
    const alternative = addition.gain >= target
      ? ' The rear-addition estimate reaches the area goal at '+area(addition.gain)+'.' : ''
    checks.push('The measured garage has '+area(garage)+' of net space against a '+area(target)+
      ' goal. This conversion cannot supply the full area within that measured space.'+alternative)
  } else if (conversion.gain !== null && addition.gain !== null && (conversion.gain >= target) !== (addition.gain >= target)) {
    const [above, below] = conversion.gain >= target ? [conversion, addition] : [addition, conversion]
    checks.push(above.name+' is estimated at '+area(above.gain)+' against the '+area(target)+
      ' goal. '+below.name+' is estimated at '+area(below.gain)+'.')
  }
  const yard = createYardCase(project, evidence, day)
  const geometry = yard && assessRearYard(yard, yard.original)
  if (geometry?.status === 'ready' && geometry.overlapIn > 0) {
    checks.push('The saved rear-addition rectangle overlaps the reviewed rear-yard line by '+geometry.overlapIn+
      ' in ('+geometry.request.proposedDepthIn+' in proposed, '+geometry.availableIn+
      ' in available). Confirm the rectangle matches the area estimate.')
  }
  return checks
}

export function compareOptions(project, day = assessmentDay()) {
  const facts = project.conditions?.facts ?? {}
  const conditions = assessConditions(facts,day)
  if (conditions.manual) return []
  const estimates = project.options?.estimates ?? {}
  const limit = garageAreaLimit(facts,day)
  const conversionError = conversionAreaError(estimates.conversionNet, limit)
  const conversion = conversionError ? null : estimates.conversionNet ?? null
  const target = project.goal.area
  const observed = key => currentCondition(facts[key],day)
  const disruption = observed('occupancy')
  const delta = gain => gain === null ? null : gain - target
  return [
    {
      id:'conversion', name:optionNames.conversion,
      gain:conversion, delta:delta(conversion), footprint:0,
      parking:observed('parking') || 'Garage parking and storage loss unknown.',
      yard:'Uses space within the existing footprint.',
      disruption:disruption || 'Confirm access and disruption during interior work.',
      priority:project.goal.priority === 'parking' ? 'parking' : project.goal.priority === 'disruption' ? 'disruption' : null,
      evidence:garageAreaEvidence(limit),
      costEvidence:'Unknown · no cost source recorded.',
      question:conversionError
        ? conversionError+' Revise the conversion estimate against the updated measured garage area.'
        : 'Can measured headroom, access and existing use support conversion?',
      reviewer:'Architect',
    },
    {
      id:'addition', name:optionNames.addition,
      gain:estimates.additionNet ?? null, delta:delta(estimates.additionNet ?? null), footprint:estimates.additionFootprint ?? null,
      parking:'Confirm whether construction affects access, parking or storage.',
      yard:'Uses rear-yard space. Verify depth and applicable constraints.',
      disruption:disruption || 'Confirm occupied work and access while connecting the new space.',
      priority:project.goal.priority === 'yard' ? 'yard' : project.goal.priority === 'disruption' ? 'disruption' : null,
      evidence:'Professional-entered estimates. Planning constraint review pending.',
      costEvidence:'Unknown · no cost source recorded.',
      question:'How much rear-yard depth is available after site measurement and Planning review?',
      reviewer:'Architect and SF Planning',
    },
  ]
}
