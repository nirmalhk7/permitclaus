import { usableObservationDate } from './conditions.mjs'
import { currentEvidence } from './evidence.mjs'
import { currentFilings, purposes } from './filings.mjs'
import { pathway } from './pathway.mjs'

export const agencies = ['Planning','DBI']
export const channels = ['Counter','Phone','Email']
export const outcomes = {follow:'Follow-up needed',conflict:'Conflicting advice',recorded:'Answer recorded'}

function questions(project,plan) {
  if (!plan) return []
  const scope = [project.id,project.parcel.blockLot,project.revision,project.options.choice.option,
    project.paperwork?.routeRevision ?? 0,plan.route,plan.contact]
  function topic(id,label) {
    return {key:JSON.stringify([...scope,id,label]),label}
  }
  const topics = plan.items.map(item=>topic(item.id,item.action))
  for (const warning of plan.warnings) topics.push(topic('question',warning))
  const saved = currentFilings(project)
  for (const link of saved?.links ?? []) {
    const row = saved.rows.find(r=>r.record_id === link.id)
    topics.push(topic(['record',link.linkedAt],'Record '+link.id+' · Source updated '+row.data_as_of+' · '+purposes[link.purpose]))
  }
  return topics
}

export function replyLog(project,plan,day) {
  const topics = questions(project,plan)
  const keys = new Set(topics.map(t=>t.key))
  const entries = project.replies ?? []
  const latest = new Map()
  for (const entry of entries) {
    if (keys.has(entry.key)) latest.set(entry.agency+entry.key,entry)
  }
  const current = [...latest.values()].filter(entry=>usableObservationDate(entry.date,day))
  return {topics,current,version:entries.length}
}

export function saveReply(project,input,day,parcel = project.parcel) {
  const plan = pathway(project,currentEvidence(project,day),day,parcel)
  const log = replyLog(project,plan,day)
  const topic = log.topics.find(t=>t.key === input.key)
  if (!topic || log.version !== input.version) throw new Error('The question or response changed. Reload before saving.')
  const {agency,channel,date,status} = input
  if (!agencies.includes(agency) || !channels.includes(channel) || !Object.hasOwn(outcomes,status) || !usableObservationDate(date,day)) {
    throw new Error('Check the agency, channel, response date and follow-up status.')
  }
  const note = input.note?.trim()
  const share = input.share === true
  const summary = share ? input.summary?.trim() : ''
  if (!note || (share && !summary)) throw new Error('Enter a private note and any summary you choose to share.')
  const entry = {...topic,revision:project.revision,number:log.version+1,agency,channel,date,status,
    note:note.slice(0,500),share,summary:summary.slice(0,300)}
  return {...project,replies:[...(project.replies ?? []),entry]}
}
