import { replyLog, outcomes } from './replies.mjs'
import { dataset, recordsOffice } from './filings.mjs'
import { pathway, routes, processGuide } from './pathway.mjs'
import { existingUses, intendedUses, priorities } from './brief.mjs'
import { parcelEvidenceNotice, parcelScopeNotice, pilotExclusionNotice, retainedPilotExclusion, savedProjectScope } from './parcel-scope.mjs'
import { mappedCitationLabel, mappedZoningCitations } from '../evidence/mapped-citations.mjs'
import { assessConditions, assessmentDay, completedCheck, conditionFields, confidenceLevels, factSources, usableObservationDate } from './conditions.mjs'
import { compareOptions, currentChoice, footprintEvidence, optionNames } from './options.mjs'
import { safeRuleEvidence } from './reviewed-rule.mjs'
import { createYardCase } from './yard.mjs'
import { nextEvidence } from './next-evidence.mjs'
import { assessRearYard, compareVerification } from '../rear-yard/geometry.mjs'
import { independentlyCheckDepth } from '../rear-yard/arithmetic.mjs'

export const agencySources = [
  {id:'planning', title:'SF Planning · Homeowners', url:'https://sfplanning.org/homeowners', checked:'2026-12-21'},
  {id:'dbi', title:'Department of Building Inspection · Permit applications', url:'https://www.sf.gov/permit-application-timelines-expiration-and-extensions', checked:'2026-12-21'},
]

const html = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char])

const ft = value => value === null ? 'Unknown' : Number(value).toLocaleString('en-US',{maximumFractionDigits:2})+' ft²'

function link(url, title) {
  try {
    if (new URL(url).protocol === 'https:') return '<a href="'+html(url)+'">'+html(title)+'</a>'
  } catch { /* Keep an invalid source label as plain text. */ }
  return html(title)
}

function currentGuidance(source,date) {
  const age = Date.parse(date) - Date.parse(source?.checked)
  return Number.isFinite(age) && age >= 0 && age <= 180*86400000
}

// Compare time-sensitive inputs, without retaining another copy of private project data.
export function packetContext(project,parcel,evidence,asOf) {
  const day = assessmentDay(asOf)
  const scope = savedProjectScope(project,parcel,evidence)
  const review = completedCheck(project.scenarioReview,project.revision,day)
  const plan = pathway(project,evidence,day,parcel)
  return JSON.stringify([
    replyLog(project,plan,day).current.map(row=>row.number),
    scope, review?.recordedAt, plan?.checked, plan?.route, plan?.warnings,
    agencySources.map(source=>[source.checked,currentGuidance(source,asOf)]),
    evidence?.questions.map(q=>[q.evidenceKey,q.open]),
    Object.entries(evidence?.sources ?? {}).map(([id,source])=>[id,source.sourceDate,source.retrievedAt]),
    ...(project.sourceVersions ? [project.sourceVersions] : []),
  ])
}

function tasksFor(choice, sources, date) {
  const rows = []
  const ask = (agency, trigger, owner, document, evidence) => rows.push({agency,trigger,owner,document,evidence})
  if (choice?.option === 'conversion') {
    ask('Professional preparation','Attached garage conversion','Architect','Verify existing use and document measured interior conditions, clear headroom and access.','Existing-conditions sheet and city records')
  } else if (choice?.option === 'addition') {
    ask('Professional preparation','One-story rear addition','Architect','Document site dimensions and proposed footprint, plus rear-yard and structure measurements.','Measured site plan and preliminary footprint')
  } else {
    ask('Professional preparation','Option still undecided','Architect','Confirm which option to investigate and complete its measurements.','Option comparison')
  }
  const route = [
    ['planning','SF Planning','Verify applicable use and site controls. Ask whether concurrent review or further review applies.','Permit coordinator','Scope summary, parcel evidence and plans needed for the confirmed route.'],
    ['dbi','DBI building permit review','Once scope is defined, confirm building permit review and required materials for this case.','Permit coordinator','Confirm the applicable drawing and document set with DBI.'],
  ]
  for (const [id,agency,trigger,owner,document] of route) {
    const source = sources.find(item => item.id === id)
    const current = currentGuidance(source,date)
    ask(agency,trigger,owner,document,current ? source.title : 'Verify current agency guidance; source missing or needs recheck.')
  }
  return rows
}

function yardDiagram(project, report, day) {
  const yard = createYardCase(project,report,day)
  if (!yard) return ''
  const plan = assessRearYard(yard,yard.original)
  let verdict
  if (plan.status === 'ready') {
    try { verdict = compareVerification(plan,independentlyCheckDepth(plan.request)) } catch { /* Withhold the diagram when verification fails. */ }
  }
  if (!verdict) return '<h2>Rear-yard constraint</h2><p>Professional review required. Confirm the survey, current rule and independent depth check before using a diagram.</p>'
  const rect = (box,style) => box ? '<rect x="'+box.minX+'" y="'+box.minY+'" width="'+(box.maxX-box.minX)+
    '" height="'+(box.maxY-box.minY)+'" vector-effect="non-scaling-stroke" '+style+'/>' : ''
  const diagram = '<svg role="img" aria-label="Plan showing the house, reviewed rear yard and proposed addition" '+
    'style="width:min(100%,300px);max-height:70mm" viewBox="0 0 '+plan.lot.maxX+' '+plan.lot.maxY+'">'+
    rect(plan.lot,'fill="#fff" stroke="#243c33"')+rect(plan.requiredYard,'fill="#ffd9d9"')+
    rect(plan.remainingStrip,'fill="#d6eee0"')+rect(plan.house,'fill="#66756e"')+
    rect(plan.overlap,'fill="#d46262"')+rect(plan.footprint,'fill="none" stroke="#174a39" stroke-width="2"')+'</svg>'
  return '<section style="break-inside:avoid"><h2>Reviewed rear-yard depth</h2><p>'+plan.request.proposedDepthIn+
    ' in requested · '+plan.availableIn+' in available · '+(verdict === 'overlap' ? plan.overlapIn+
    ' in overlap' : 'Depth condition met only')+'. Partial check; other constraints require review.</p>'+diagram+
    '<p>Front at top. Gray house, green remaining strip, pink required yard, dark outline proposed footprint.</p>'+
    '<p>'+link(yard.rule.sourceUrl,yard.rule.sourceLabel)+' · '+html(yard.rule.version)+' · Effective '+html(yard.rule.effectiveDate)+'</p></section>'
}

function dispositionSources(report) {
  return (report?.questions ?? []).filter(question => !question.open && question.disposition)
    .map(({disposition}) => '<li>Professional review for the recorded scope · '+html(disposition.reviewerRole)+
      ' · '+html(disposition.rationale)+' · Reviewed revision '+html(disposition.projectRevision ?? 'unrecorded')+
      ' · Expires '+html(disposition.expiresAt)+'</li>')
}

function observationConfidence(fact, day) {
  const confidence = confidenceLevels[fact.confidence]
  return usableObservationDate(fact.date,day) ? confidence : 'Date pending verification · Recorded confidence '+confidence
}

function replyContents(entries) {
  const rows = entries.map(row=>{
    if (row.share !== true) return row.status === 'recorded' ? '' : '<li>'+html(outcomes[row.status])+' · '+html(row.label)+'</li>'
    const line = [row.agency,row.channel,row.date,outcomes[row.status],row.label,row.summary].join(' · ')
    return '<li>'+html(line)+'</li>'
  }).join('')
  return rows ? '<h3>Agency follow-up</h3><p>Owner-reported, unverified. No approval established.</p><ul>'+rows+'</ul>' : ''
}

function preparation(plan) {
  if (!plan) return ''
  const route = routes[plan.route]+(plan.contact ? ' · Owner reports Planning response on '+plan.contact : '')
  const rows = plan.items.map(item=>'<li><strong>'+(item.gathered ? 'Gathered' : 'To gather')+
    '</strong> · '+html(item.owner)+' · '+html(item.action)+' '+link(item.url,item.label)+'</li>')
  return '<h2>Prepare for permit review</h2><p>'+html(plan.context)+'</p><p>'+html(route)+'</p>'+
    '<p>'+html(plan.summary)+' · Owner checklist only. City requirements and approval remain unconfirmed.</p>'+
    '<h3>Questions for the Planning Counter</h3><p>'+html(plan.inquiry).replaceAll('\n','<br>').replace(dataset,link(dataset,'DataSF building permits')+' · '+link(recordsOffice,'DBI Records'))+'</p>'+
    link(processGuide,'Planning approval process')+
    '<ol>'+rows.join('')+'</ol><p>Sources checked '+html(plan.checked)+'</p>'
}

function assessmentContents(project, {createdAt,sources,report,assessment,day}) {
  const choice = currentChoice(project,day)
  const questions = report ? report.questions.filter(question => question.open).map(question => question.text) :
    ['Review overlay and controlling-rule evidence for this parcel. City evidence is unavailable in this packet.']
  const verifiedFacts = Object.entries(project.conditions?.facts ?? {}).filter(([key,fact]) =>
    typeof fact.value === 'number' || Object.hasOwn(conditionFields[key]?.choices ?? {},fact.value))
  const facts = verifiedFacts.map(([key,fact]) => '<li>'+html(conditionFields[key].label)+' · '+
    html(conditionFields[key].choices?.[fact.value] ?? fact.value)+' · '+html(factSources[fact.source])+
    ' · '+html(fact.date)+' · '+html(observationConfidence(fact,day))+'</li>').join('')
  const options = compareOptions(project,day).map(option => '<article><h3>'+html(option.name)+'</h3><p>Estimated net gain '+
    html(ft(option.gain))+' · Added footprint '+html(ft(option.footprint))+'</p><p>'+html(option.yard)+
    '</p><p>'+html(option.evidence)+'</p><p>Cost and budget · '+html(option.costEvidence)+'</p><p>'+html(option.question)+' <strong>'+html(option.reviewer)+'</strong></p></article>').join('')
  const plan = pathway(project,report,day)
  const next = nextEvidence(project,report,null,day)
  const steps = tasksFor(choice,sources,createdAt).map(task => '<li><strong>'+html(task.agency)+'</strong> · Open'+
    '<dl><dt>Trigger</dt><dd>'+html(task.trigger)+'</dd><dt>Responsible role</dt><dd>'+html(task.owner)+
    '</dd><dt>Document or action</dt><dd>'+html(task.document)+'</dd><dt>Evidence</dt><dd>'+html(task.evidence)+'</dd></dl></li>').join('')
  const sourceList = [...sources.map(source => '<li>'+link(source.url,source.title)+' · Checked '+html(source.checked)+'</li>'),
    ...dispositionSources(report)]
  for (const citation of mappedZoningCitations(report?.sources.zoning)) {
    sourceList.push('<li>Mapped zoning citation for review · '+link(citation.url,mappedCitationLabel(citation))+'</li>')
  }
  for (const source of Object.values(report?.sources ?? {})) {
    sourceList.push('<li>'+link(source.url,source.datasetOrSection)+' · '+html(source.status)+
      (source.values?.length ? ' · '+html(source.values.join(', ')) : '')+
      ' · Source date '+html(source.sourceDate || 'unknown')+' · Retrieved '+html(source.retrievedAt || 'unavailable')+
      ' · '+html(source.scope)+' · Effective version '+html(source.effectiveVersion?.version || 'unverified')+
      (source.effectiveVersion?.effectiveDate ? ' · Effective '+html(source.effectiveVersion.effectiveDate) : '')+'</li>')
  }
  return '<h2>Existing conditions</h2><p>House footprint '+html(ft(assessment.houseArea))+
    ' · Measured garage net area '+html(ft(assessment.garageNet))+'</p>'+
    (facts ? '<ul>'+facts+'</ul>' : '<p>Measurements pending.</p>')+
    '<h2>Candidate options</h2>'+options+'<p>'+html(footprintEvidence(project))+'</p>'+
    '<p><strong>Preferred path</strong> '+html(choice ? optionNames[choice.option] : 'Undecided')+'</p>'+
    preparation(plan)+replyContents(replyLog(project,plan,day).current)+yardDiagram(project,report,day)+'<h2>Next evidence decision</h2><p>'+html(next.fact)+'</p><p>Responsible: '+html(next.role)+' · Source: '+html(next.source)+' · Dependency: '+html(next.dependency)+'</p><p>Review route, fees and timing remain unknown until the agencies confirm the scope.</p><h2>Checklist and document gaps</h2><p>Professional preparation and potential city review steps. Ask the agencies to confirm requirements for this case.</p>'+
    '<ol>'+steps+'</ol><h2>Open questions</h2><ul>'+
    assessment.questions.map(question => '<li>Architect · '+html(question)+'</li>').join('')+
    questions.map(question => '<li>Permit coordinator · '+html(question)+'</li>').join('')+
    '</ul><h2>Sources</h2><ul>'+sourceList.join('')+'</ul>'
}

const scopeNotices = {reconcile:parcelScopeNotice,'parcel-evidence':parcelEvidenceNotice}

export function renderPacket(project, {createdAt = new Date().toISOString(), sources = agencySources, evidence = null, currentParcel = project.parcel} = {}) {
  const {goal,parcel,revision} = project
  const day = assessmentDay(createdAt)
  const report = evidence?.parcelId === parcel.blockLot ? safeRuleEvidence(evidence) : null
  const caseScope = savedProjectScope(project,currentParcel,report)
  const assessment = assessConditions(project.conditions?.facts,day)
  const pilot = caseScope === 'pilot' && !assessment.manual
  const check = pilot && completedCheck(project.scenarioReview,revision,day)
  const review = check ? 'Professional scenario review recorded on '+check.date+'.' : 'Professional scenario review pending.'
  const propertyUrl = 'https://sfplanninggis.org/pim?search='+encodeURIComponent(parcel.address)
  const scope = '<p>'+html(existingUses[goal.existingUse])+' · '+html(intendedUses[goal.intendedUse])+
    ' · '+html(ft(goal.area))+' extra usable area · '+html(priorities[goal.priority])+'</p>'
  const referral = caseScope === 'outside' && retainedPilotExclusion(project) ? pilotExclusionNotice : scopeNotices[caseScope]
  const contents = pilot ? assessmentContents(project,{createdAt,sources,report,assessment,day}) :
    '<h2>Scope and referral</h2><p>'+html(referral ?? 'Ask SF Planning to establish applicable use, parcel evidence and review scope.')+'</p>'
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>Permit Claus review packet · Revision '+html(revision)+'</title><style>'+
    'body{font:16px/1.5 system-ui,sans-serif;margin:2rem auto;padding:0 1rem;max-width:54rem;color:#192b23;overflow-wrap:anywhere}'+
    'h2{border-bottom:1px solid #aaa} h2,h3{break-after:avoid} dt{font-weight:650} dd{margin:0 0 .35rem} a{color:#174a39}'+
    '@media print{body{margin:0;font-size:10.5pt} article,ol>li{break-inside:avoid} @page{margin:14mm}}'+
    '</style></head><body><header><h1>San Francisco review packet</h1><p>Revision '+html(revision)+
    ' · Prepared '+html(day)+'</p><p>'+html(parcel.address)+' · Block / lot '+
    html(parcel.blockLot ? parcel.block+' / '+parcel.lot : 'unverified')+' · '+link(propertyUrl,'SF Property Information Map')+
    '</p><p>'+html(review)+' Preliminary project handoff. Permit approval comes from the City.</p></header>'+scope+contents+'</body></html>'
}
