import { usableObservationDate } from './conditions.mjs'

export const recordsOffice = 'https://dbiweb02.sfgov.org/Dbi_rep_req/Default2.aspx'
export const dataset = 'https://data.sf.gov/d/i98e-djp9'
export const purposes = {
  use:'Check existing use against the approved plans.',
  work:'Compare prior work with the proposed scope.',
  conflict:'Resolve conflicting records before relying on the plans.',
}
const fields = ['block','lot','permit_number','record_id','permit_type_definition','filed_date','issued_date','completed_date','status','status_date','existing_use','proposed_use','data_as_of']
export const projection = fields.join(',')
const statuses = {
  unavailable:'Search unavailable. Retry or ask DBI for the parcel file.',
  empty:'No matching rows returned. Earlier work may be missing from this dataset.',
  ambiguous:'Parcel, identifier or filing dates are ambiguous. Confirm original records with DBI.',
  matched:'Review these filings with DBI.',
  partial:'Only the first 20 rows are shown. Check DataSF for further records.',
}
export const caution = 'A filing cannot establish lawful use, approval or completion. Ask DBI for the stamped plans and final inspection record.'

export function permittedFields(row) {
  return Object.fromEntries(fields.map(key=>[key,typeof row?.[key] === 'string' ? row[key].trim() : '']))
}

// DataSF calendar timestamps are local. Compare calendar days without shifting time zones.
function validStamp(value,latest) {
  const format = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?Z?)?$/
  return format.test(value) && usableObservationDate(value.slice(0,10),latest)
}

function validRecord(row,parcel,day) {
  const same = row.block === parcel.block && row.lot === parcel.lot
  const identified = row.record_id && row.permit_number
  if (!same || !identified || !validStamp(row.data_as_of,day)) return false
  const sourceDay = row.data_as_of.slice(0,10)
  const events = [row.filed_date,row.issued_date,row.completed_date,row.status_date]
  return events.every(value=>!value || validStamp(value,sourceDay))
}

// A status update is not a milestone. Compare only known events, including
// filing directly against completion when the issuance date is absent.
function reversedEvents(row) {
  const days = [row.filed_date,row.issued_date,row.completed_date]
    .filter(Boolean).map(value=>value.slice(0,10))
  return days.some((day,index)=>index > 0 && day < days[index-1])
}

const dateWarning = 'Filing, issuance or completion dates are out of order. Confirm the event dates with DBI.'

function quarantine(rows) {
  const reason = rows.some(reversedEvents)
    ? dateWarning
    : statuses.ambiguous
  return {status:'ambiguous',rows:[],links:[],reason}
}

function reconcile(rows,parcel,day) {
  if (!Array.isArray(rows)) return {status:'unavailable',rows:[]}
  const unique = new Map()
  for (const row of rows.map(permittedFields)) {
    const previous = unique.get(row.record_id)
    const conflict = previous && JSON.stringify(previous) !== JSON.stringify(row)
    if (conflict || !validRecord(row,parcel,day)) return quarantine([])
    if (reversedEvents(row)) return quarantine([row])
    unique.set(row.record_id,row)
  }
  let status = rows.length ? 'matched' : 'empty'
  if (rows.length > 20) status = 'partial'
  return {status,rows:[...unique.values()].slice(0,20)}
}

export function currentFilings(project) {
  const saved = project.filings
  if (saved?.revision !== project.revision || saved?.parcel !== project.parcel.blockLot) return null
  if (saved.rows.some(row=>!validRecord(row,project.parcel,saved.day) || reversedEvents(row))) {
    return {...saved,...quarantine(saved.rows)}
  }
  return saved
}

function ensureVersion(project,version) {
  if ((project.filings?.version ?? 0) !== version) throw new Error('Permit evidence changed. Reload before continuing.')
}

function update(project,next) {
  const prior = project.filings
  const archived = project.filingHistory ?? []
  const changed = prior?.links !== next.links
  const filingHistory = changed && prior?.links.length ? [...archived,{revision:prior.revision,notes:notes(prior)}] : archived
  return {...project,filingHistory,filings:{...next,version:(prior?.version ?? 0)+1}}
}

export function saveFilings(project,rows,version,day) {
  ensureVersion(project,version)
  const result = reconcile(rows,project.parcel,day)
  const saved = currentFilings(project)
  const same = saved?.status === result.status && JSON.stringify(saved.rows) === JSON.stringify(result.rows)
  const links = same ? saved.links : []
  return update(project,{...result,day,links,revision:project.revision,parcel:project.parcel.blockLot})
}

export function attachFiling(project,id,purpose,version) {
  ensureVersion(project,version)
  const saved = currentFilings(project)
  if (!saved?.rows.some(row=>row.record_id === id)) throw new Error('Refresh permit records for this revision.')
  const links = saved.links.filter(link=>link.id !== id)
  if (purpose) {
    if (!Object.hasOwn(purposes,purpose)) throw new Error('Choose how this filing applies.')
    links.push({id,purpose,linkedAt:version+1})
  }
  return update(project,{...saved,links})
}

export function filingLabel(row) {
  return 'Permit '+row.permit_number+' · Record '+row.record_id+' · '+(row.permit_type_definition || 'Scope unknown')+
    ' · Filed '+(row.filed_date.slice(0,10) || 'unknown')+
    ' · Reported issuance '+(row.issued_date.slice(0,10) || 'unknown')+' · Reported completion '+(row.completed_date.slice(0,10) || 'unknown')+
    ' · Reported status '+(row.status || 'unknown')+
    ' ('+(row.status_date.slice(0,10) || 'date unknown')+') · Existing use '+(row.existing_use || 'unknown')+
    ' · Proposed use '+(row.proposed_use || 'unknown')+' · Source updated '+row.data_as_of
}

export function filingSummary(saved) {
  const output = ['DBI Building Permits · Checked '+saved.day+' · '+(saved.reason ?? statuses[saved.status]),caution]
  const permits = saved.rows.map(row=>row.permit_number)
  if (new Set(permits).size !== permits.length) output.push('Multiple rows share a permit number. Confirm the applicable record and unit with DBI.')
  const uses = saved.rows.map(row=>row.existing_use).filter(Boolean)
  if (new Set(uses).size > 1) output.push('Reported existing uses differ across filings. Confirm the relevant unit, dates and any approved change of use with DBI.')
  return output
}

// Archived projects retain display lines only. Recheck the dates on each
// original line, keeping the historical values even after a corrected search.
function historical(entry) {
  const conflict = entry.notes.some(note=>{
    const dates = note.match(/ · Filed (\S+) · Reported issuance (\S+) · Reported completion (\S+)/)
    if (!dates) return false
    const [filed_date,issued_date,completed_date] = dates.slice(1).map(d=>d === 'unknown' ? '' : d)
    return reversedEvents({filed_date,issued_date,completed_date})
  })
  return conflict ? {...entry,notes:[dateWarning,...entry.notes]} : entry
}

export function earlierFilings(project) {
  const earlier = (project.filingHistory ?? []).map(historical)
  const last = project.filings
  if (!last?.links.length || currentFilings(project)) return earlier
  return [...earlier,historical({revision:last.revision,notes:notes(last)})]
}

function notes(saved) {
  const output = filingSummary(saved)
  for (const {id,purpose} of saved.links) {
    const row = saved.rows.find(item=>item.record_id === id)
    if (row.existing_use && row.proposed_use && row.existing_use !== row.proposed_use) {
      output.push('Record '+id+' proposes a different use. Was that change authorized and inspected?')
    }
    output.push(filingLabel(row)+' · '+purposes[purpose])
  }
  return output
}

export function filingNotes(project) {
  const saved = currentFilings(project)
  return saved ? notes(saved) : []
}
