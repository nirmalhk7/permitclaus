export const conditionFields = {
  houseWidth:{label:'House footprint width (in)', type:'inches'},
  houseDepth:{label:'House footprint depth (in)', type:'inches'},
  garageGross:{label:'Garage gross area (ft²)', type:'area'},
  garageNet:{label:'Garage net usable area (ft²)', type:'area'},
  headroom:{label:'Garage clear headroom (in)', type:'inches'},
  attachment:{label:'Garage attachment', choices:{attached:'Attached', detached:'Detached'}},
  buildings:{label:'Buildings on the parcel', choices:{one:'One', multiple:'Multiple'}},
  access:{label:'Garage access', type:'text'},
  use:{label:'Observed garage use', type:'text'},
  parking:{label:'Parking and storage that would be lost', type:'text'},
  occupancy:{label:'Occupant constraints', type:'text'},
  historicFootprint:{label:'Historic house footprint (ft²)', type:'area'},
}
export const factSources = {site:'Site measurement or observation', plan:'Provided drawing', owner:'Owner report', historic:'Historic model', filing:'Permit filing'}
export const confidenceLevels = {measured:'Measured or directly observed', estimate:'Estimate', reported:'Reported, needs verification'}

function validDate(value) {
  const date = new Date(value)
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value
}

export function saveConditions(project, raw, review) {
  const facts = Object.fromEntries(Object.entries(conditionFields).flatMap(([key, field]) => {
    const input = raw[key]
    const text = String(input?.value ?? '').trim()
    if (!text) return []
    const numeric = field.type === 'area' || field.type === 'inches'
    const value = numeric ? Number(text) : text
    if (numeric && (!/^\d+(?:\.\d+)?$/.test(text) || !Number.isFinite(value) ||
      value <= 0 || value > Number.MAX_SAFE_INTEGER || (field.type === 'inches' && !Number.isSafeInteger(value)))) {
      throw new Error(field.label + ' needs a positive ' + (field.type === 'inches' ? 'whole inch value.' : 'area.'))
    }
    if (field.choices && !Object.hasOwn(field.choices,value)) throw new Error('Choose a valid ' + field.label.toLowerCase() + '.')
    if (!Object.hasOwn(factSources,input.source) || !Object.hasOwn(confidenceLevels,input.confidence) || !validDate(input.date)) {
      throw new Error('Enter a source, date and confidence for ' + field.label.toLowerCase() + '.')
    }
    return [[key,{value:numeric ? value : value.slice(0,300), source:input.source, date:input.date, confidence:input.confidence}]]
  }))
  if (facts.garageNet && facts.garageGross && facts.garageNet.value > facts.garageGross.value) {
    throw new Error('Garage net usable area must be within its gross area.')
  }
  if (review && (!review.role?.trim() || !validDate(review.date))) throw new Error('Enter the professional role and review date.')
  const revision = project.revision + 1
  return {...project,revision,conditions:{facts, review:review ? {role:review.role.trim().slice(0,80),date:review.date,revision} : null}}
}

export function siteMeasurement(fact) {
  return fact?.source === 'site' && fact.confidence === 'measured' ? fact.value : null
}

export function assessConditions(facts = {}) {
  const current = key => !['historic','filing'].includes(facts[key]?.source) ? facts[key]?.value : undefined
  const width = current('houseWidth')
  const depth = current('houseDepth')
  const houseArea = width && depth ? width * depth / 144 : null
  const historic = facts.historicFootprint?.value
  const manual = current('attachment') === 'detached' || current('buildings') === 'multiple'
  const questions = []
  if (manual) questions.push('Ask an architect to review detached garages or multiple buildings separately.')
  if (!houseArea) questions.push('Measure the house footprint at the site.')
  if (houseArea && historic && Math.abs(houseArea - historic) >= 1) questions.push('Reconcile the current measurements with the historic footprint.')
  if (!siteMeasurement(facts.attachment)) questions.push('Confirm whether the garage is attached during the site visit.')
  if (!siteMeasurement(facts.headroom)) questions.push('Measure clear garage headroom during the site visit.')
  if (!siteMeasurement(facts.access)) questions.push('Verify garage access during the site visit.')
  const garageNet = siteMeasurement(facts.garageNet)
  if (garageNet === null) questions.push('Measure the net area available for conversion.')
  questions.push('Confirm lawful existing use with the city. Observations, historic geometry and permit history are context.')
  return {houseArea,garageNet,manual,questions}
}
