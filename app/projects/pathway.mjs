import { filingNotes, dataset, currentFilings } from './filings.mjs'
import { assessConditions, assessmentDay, usableObservationDate } from './conditions.mjs'
import { currentChoice, optionNames } from './options.mjs'
import { confirmsParcelScope, savedProjectScope } from './parcel-scope.mjs'

export const routes = {
  unknown:'Route unknown',
  prj:'Residential project intake (PRJ)',
  concurrent:'Joint counter review',
  split:'Planning counter and DBI in-house review',
  other:'Ministerial, other or conflicting advice',
}

export const processGuide = 'https://sfplanning.org/updated-planning-approval'
const checked = '2026-12-31'
const planning = ['SF Planning homeowner guide','https://sfplanning.org/homeowners']
const intake = ['Development Review Intake Checklist · v.072126, p. 1','https://sfplanning.org/sites/default/files/forms/Intake_Checklist.pdf']
const prj = ['Small Residential Project Application · v.101926, p. 1','https://sfplanning.org/sites/default/files/forms/PRJ_Residential_Application.pdf']
const dbi = ['DBI building permit application · Form 3/8','https://www.sf.gov/file/form-3-8-building-permit']

function documents(option,route) {
  const drawings = option === 'addition'
    ? 'Draw the existing and proposed footprint, rear yard and exterior changes. Ask Planning about design review, notice and pre-application steps.'
    : 'Document existing use, access, headroom and proposed interior changes. Identify any change to the garage opening or façade for Planning.'
  const rows = [
    ['scope','Owner','Gather the parcel record and scope summary. Ask Planning to confirm lawful use, zoning and the review route.',planning],
    ['drawings','Architect',drawings,planning],
  ]
  if (route === 'prj') {
    rows.push(
      ['application','Owner','For a small residential PRJ of up to six units, prepare the online application or the PDF alternative. Confirm eligibility with Planning.',prj],
      ['plans','Architect','Prepare PDF plans formatted for 11 × 17 printing. Check supplements and agent authorization if someone files for the owner.',intake],
      ['letter','Owner','Collect the Planning Approval Letter before applying for a building permit on this route.',prj],
    )
  }
  if (route === 'other') rows.push(['clarify','Owner','Obtain written clarification of the applicable application and supporting materials. Do not assume PRJ applies.',intake])
  if (route === 'split') rows.push(['electronic','Architect','Confirm electronic DBI submission and how to obtain the Planning Approval Letter during review.',['Planning approval process',processGuide]])
  const step = route === 'concurrent' ? 'Confirm a combined plan set and counter eligibility with both agencies. ' : ''
  rows.push(['dbi-'+route,'Permit coordinator',step+'Ask DBI whether the shared application needs Form 3 for other agencies’ review or Form 8 for over-the-counter issuance. Confirm the plan set and record the answer.',dbi])
  return rows.map(([id,owner,action,[label,url]])=>({id,owner,action,label,url}))
}

function scopeQuestions(project,option) {
  if (option === 'conversion') return [
    'Verify lawful garage use with City records. Will changes to parking, structure or the exterior opening require separate review?',
  ]
  const area = project.options.estimates?.additionFootprint
  return [
    area ? 'Proposed footprint estimate '+area+' ft². Confirm depth and adjoining conditions using measured plans.' : 'Obtain a measured site plan and proposed footprint.',
    'Do preservation review, neighbor notice or a pre-application meeting apply to this addition?',
  ]
}

function warningsFor(project,report,day,option) {
  const warnings = scopeQuestions(project,option)
  // Editorial review interval, independent of City deadlines.
  const age = Date.parse(day) - Date.parse(checked)
  if (!(age >= 0 && age <= 180*86400000)) warnings.push('Recheck the linked City guidance before relying on these steps.')
  if (!report || report.parcelId !== project.parcel.blockLot) return [...warnings,'Load parcel evidence before relying on the recorded zoning.']
  if (!confirmsParcelScope(project.parcel,report)) warnings.push('Reconcile the parcel record and mapped zoning with Planning.')
  return warnings.concat(report.questions.filter(q=>q.open).map(q=>q.text))
}

function inquiryFor(project,context,warnings) {
  return [
    context,
    'We want '+project.goal.area+' ft² of extra usable space in the same dwelling.',
    'Can Planning and DBI review this together at the counter, does DBI need in-house review, or must we obtain Planning approval first?',
    'Which application, drawings and supporting documents should we prepare?',
    ...warnings,
    ...filingNotes(project),
    ...(currentFilings(project) ? [dataset] : []),
  ].join('\n')
}

export function pathway(project,report,day,parcel = project.parcel) {
  const choice = currentChoice(project,day)
  if (!choice || savedProjectScope(project,parcel,report) !== 'pilot' || assessConditions(project.conditions?.facts,day).manual) return null
  const {revision} = project
  const saved = project.paperwork
  const current = saved?.revision === revision && saved.option === choice.option ? saved : null
  const route = current && Object.hasOwn(routes,current.route) && usableObservationDate(current.contact,day) ? current.route : 'unknown'
  const items = documents(choice.option,route).map(row=>({...row,gathered:current?.items?.includes(row.id) ?? false}))
  const contact = route === 'unknown' ? '' : current.contact
  const summary = items.filter(item=>item.gathered).length+' of '+items.length+' gathered'
  const context = 'Block / lot '+parcel.block+' / '+parcel.lot+' · '+parcel.zoning+' · '+optionNames[choice.option]+' · Revision '+revision
  const warnings = warningsFor(project,report,day,choice.option)
  if (route === 'other') warnings.unshift('Resolve conflicting or special routing instructions before choosing forms.')
  const inquiry = inquiryFor(project,context,warnings)
  const evidenceQuestions = report?.parcelId === project.parcel.blockLot ? report.questions.filter(q=>q.open) : []
  return {evidenceQuestions,filingVersion:project.filings?.version,context,route,contact,items,summary,checked,warnings,inquiry,version:saved?.version ?? 0}
}

export function savePathway(project,input,day = assessmentDay(),parcel = project.parcel) {
  const plan = pathway(project,project.evidence,day,parcel)
  if (!plan || plan.version !== input.version) throw new Error('The permit checklist changed. Reload before saving.')
  const {route} = input
  const contact = route === 'unknown' ? '' : input.contact
  if (!Object.hasOwn(routes,route) || (route !== 'unknown' && !usableObservationDate(contact,day))) {
    throw new Error('Record a valid Planning response date or leave the route unknown.')
  }
  const option = project.options.choice.option
  const items = documents(option,route).map(row=>row.id).filter(id=>input.items.includes(id))
  const sameRoute = route === plan.route && contact === plan.contact
  const routeRevision = sameRoute ? project.paperwork?.routeRevision ?? 0 : plan.version+1
  const paperwork = {routeRevision,revision:project.revision,version:plan.version+1,option,route,contact,items}
  return {...project,paperwork,checklists:[...(project.checklists ?? []),paperwork]}
}
