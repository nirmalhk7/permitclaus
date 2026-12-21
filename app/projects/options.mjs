import { assessConditions } from './conditions.mjs'
import { assessRearYard } from '../rear-yard/geometry.mjs'
import { createYardCase } from './yard.mjs'

export const optionNames = {conversion:'Attached garage conversion', addition:'One-story rear addition'}
export const optionFields = {
  conversionNet:'Estimated conversion net gain (ft²)',
  additionFootprint:'Proposed addition footprint (ft²)',
  additionNet:'Estimated addition net gain (ft²)',
}

export function currentChoice(project) {
  return project.options?.choice?.revision === project.revision ? project.options.choice : null
}

export function saveOptions(project, input) {
  if (assessConditions(project.conditions?.facts).manual) throw new Error('This property needs a separate professional review.')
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
  const net = assessConditions(project.conditions?.facts).garageNet
  if (net !== null && estimates.conversionNet > net) throw new Error('Conversion net gain exceeds the measured garage net area.')
  const revision = project.revision + 1
  const reason = String(input.reason ?? '').trim()
  if (input.selected && (!Object.hasOwn(optionNames,input.selected) || !reason)) throw new Error('Choose an option and record why.')
  const choice = input.selected ? {option:input.selected,reason:reason.slice(0,500),revision} : null
  return {...project, revision, options:{estimates,choice}}
}

const areaFormatter = new Intl.NumberFormat('en-US', {maximumSignificantDigits: 16})
const area = value => areaFormatter.format(value) + ' ft²'

export function decisionChecks(project, evidence, options = compareOptions(project)) {
  if (!options.length) return []
  const [conversion, addition] = options
  const target = project.goal.area
  const garage = project.conditions?.facts?.garageNet
  const checks = []
  if (garage?.source === 'site' && garage.confidence === 'measured' && garage.value < target) {
    const alternative = addition.gain >= target
      ? ' The rear-addition estimate reaches the area goal at '+area(addition.gain)+'.' : ''
    checks.push('The measured garage has '+area(garage.value)+' of net space against a '+area(target)+
      ' goal. This conversion cannot supply the full area within that measured space.'+alternative)
  } else if (conversion.gain !== null && addition.gain !== null && (conversion.gain >= target) !== (addition.gain >= target)) {
    const [above, below] = conversion.gain >= target ? [conversion, addition] : [addition, conversion]
    checks.push(above.name+' is estimated at '+area(above.gain)+' against the '+area(target)+
      ' goal. '+below.name+' is estimated at '+area(below.gain)+'.')
  }
  const yard = createYardCase(project, evidence)
  const geometry = yard && assessRearYard(yard, yard.original)
  if (geometry?.status === 'ready' && geometry.overlapIn > 0) {
    checks.push('The saved rear-addition rectangle overlaps the reviewed rear-yard line by '+geometry.overlapIn+
      ' in ('+geometry.request.proposedDepthIn+' in proposed, '+geometry.availableIn+
      ' in available). Confirm the rectangle matches the area estimate.')
  }
  return checks
}

export function compareOptions(project) {
  const facts = project.conditions?.facts ?? {}
  const conditions = assessConditions(facts)
  if (conditions.manual) return []
  const estimates = project.options?.estimates ?? {}
  const conversion = estimates.conversionNet ?? null
  const fitsGarage = conditions.garageNet === null || conversion <= conditions.garageNet
  const target = project.goal.area
  const observed = key => ['historic','filing'].includes(facts[key]?.source) ? null : facts[key]?.value
  const disruption = observed('occupancy')
  const delta = gain => gain === null ? null : gain - target
  return [
    {
      id:'conversion', name:optionNames.conversion,
      gain:fitsGarage ? conversion : null, delta:fitsGarage ? delta(conversion) : null, footprint:0,
      parking:observed('parking') || 'Garage parking and storage loss unknown.',
      yard:'Uses space within the existing footprint.',
      disruption:disruption || 'Confirm access and disruption during interior work.',
      priority:project.goal.priority === 'parking' ? 'parking' : project.goal.priority === 'disruption' ? 'disruption' : null,
      evidence:conditions.garageNet === null ? 'Measured garage net area unavailable.' : 'Recorded garage net usable area ' + conditions.garageNet + ' ft².',
      question:fitsGarage ? 'Can measured headroom, access and existing use support conversion?' : 'Revise the conversion estimate against the updated measured garage area.',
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
      question:'How much rear-yard depth is available after site measurement and Planning review?',
      reviewer:'Architect and SF Planning',
    },
  ]
}
