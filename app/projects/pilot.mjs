export const pilotStorageKey = 'permitclaus:private-pilot:v1'
export const correctionReasons = {none:'None',measurement:'New measurement',rule:'Rule or evidence',scope:'Scope change',other:'Other'}

export function addPilotEntry(entries, raw) {
  const firm = String(raw.firm ?? '').trim()
  const job = String(raw.job ?? '').trim()
  if (![firm,job].every(code => /^[a-z0-9-]{2,30}$/i.test(code))) throw new Error('Use anonymous codes with 2–30 letters, digits or hyphens.')
  const minutes = Object.fromEntries(['baseline','actual','reviewer'].map(key => {
    const text = String(raw[key] ?? '').trim()
    const value = Number(text)
    if (text && (!/^\d+(?:\.\d+)?$/.test(text) || !Number.isFinite(value) || value > 100_000)) {
      throw new Error('Enter nonnegative minutes or leave unknown times blank.')
    }
    return [key,text ? value : null]
  }))
  const confirmed = Boolean(raw.confirmed)
  const reference = confirmed ? String(raw.reference ?? '').trim().slice(0,80) : ''
  if (confirmed && !reference) throw new Error('Enter a private manual confirmation reference for a paid order.')
  const reason = Object.hasOwn(correctionReasons,raw.reason) ? raw.reason : 'none'
  return [...entries,{id:crypto.randomUUID(),firm,job,...minutes,reason,meeting:Boolean(raw.meeting),confirmed,reference}]
}

const paid = entry => entry.confirmed === true && Boolean(entry.reference?.trim())
const paired = entry => Number.isFinite(entry.baseline) && Number.isFinite(entry.actual)

export function pilotSummary(entries) {
  const firms = new Map()
  const jobs = new Map()
  for (const entry of entries) {
    const key = JSON.stringify([entry.firm,entry.job])
    jobs.set(key,entry)
    if (!paid(entry)) continue
    if (!firms.has(entry.firm)) firms.set(entry.firm,new Set())
    firms.get(entry.firm).add(entry.job)
  }
  const paidOrders = [...firms.values()].reduce((sum,orders) => sum+orders.size,0)
  const pairs = [...jobs.values()].filter(paired).map(entry => entry.baseline-entry.actual).sort((a,b) => a-b)
  const middle = Math.floor(pairs.length/2)
  const medianSaved = pairs.length ? (pairs.length%2 ? pairs[middle] : (pairs[middle-1]+pairs[middle])/2) : null
  return {
    payingFirms:firms.size,paidOrders,repeatOrders:paidOrders-firms.size,
    missingPairs:entries.filter(entry => !paired(entry)).length,medianSaved,
    jobsUsed:new Set(entries.filter(entry => entry.meeting).map(entry => JSON.stringify([entry.firm,entry.job]))).size,
    reviewerMinutes:entries.reduce((sum,entry) => sum+(entry.reviewer ?? 0),0),
  }
}

export function anonymousRows(entries) {
  const firms = new Map(), jobs = new Map()
  return entries.map(entry => {
    if (!firms.has(entry.firm)) firms.set(entry.firm,'firm-'+(firms.size+1))
    const key = JSON.stringify([entry.firm,entry.job])
    if (!jobs.has(key)) jobs.set(key,'job-'+(jobs.size+1))
    return {
      firm:firms.get(entry.firm), job:jobs.get(key), baseline:entry.baseline, actual:entry.actual,
      reviewer:entry.reviewer, meeting:entry.meeting === true,
      correction:Object.hasOwn(correctionReasons,entry.reason) ? entry.reason : 'none', paymentConfirmed:paid(entry),
    }
  })
}
