import { appendRevision } from './history.mjs'
import { sameParcel, savedProjectScope } from './parcel-scope.mjs'

export { projectScope } from './parcel-scope.mjs'

export const existingUses = {unknown:'Unknown', home:'One existing home', storefront:'Storefront or other commercial use', other:'Other use or multiple homes'}
export const intendedUses = {same:'More space for the same dwelling', additional:'Add a dwelling', other:'Other change of use'}
export const priorities = {parking:'Keep parking', yard:'Preserve yard', disruption:'Minimize disruption'}
export const emptyGoal = {existingUse:'unknown', intendedUse:'same', area:'', priority:'parking', notes:''}

export function parcelIdentity(place, record) {
  const {eas_baseid:easId, parcel_number:expected, address} = place
  const verified = Boolean(expected && record?.blklot === expected &&
    record.block_num && record.lot_num && record.block_num + record.lot_num === expected)
  const shape = verified && record.shape
  const geometry = ['Polygon', 'MultiPolygon'].includes(shape?.type) &&
    Array.isArray(shape.coordinates) && shape.coordinates.length > 0
  return {
    easId, blockLot:verified ? expected : null, block:verified ? record.block_num : null,
    lot:verified ? record.lot_num : null, address, verified, geometry,
    zoning:verified ? record.zoning_code || null : null,
  }
}

export function reconcileParcelScope(project, current) {
  if (!current.verified || !current.blockLot || !sameParcel(project.parcel,current)) {
    throw new Error('Load a verified record for this parcel before reconciling the scope.')
  }
  if (savedProjectScope(project,current) !== 'reconcile') return project
  const {zoning,geometry,verified} = current
  const revision = project.revision+1
  return {...project,parcel:{...project.parcel,zoning,geometry,verified},
    revision,parcelScopeRevision:revision,parcelEvidencePending:true}
}

export function storageKey(parcel) {
  return 'permitclaus:briefs:v1:' + parcel.easId + ':' + (parcel.blockLot || 'address-point')
}

export function readBriefs(storage, parcel) {
  const raw = storage.getItem(storageKey(parcel))
  return raw === null ? {projects:[], active:null} : JSON.parse(raw)
}

export function writeBriefs(storage, parcel, records) {
  storage.setItem(storageKey(parcel), JSON.stringify(records))
}

export function createBrief(parcel) {
  return {id:crypto.randomUUID(), parcel, goal:{...emptyGoal}, revision:0}
}

export function saveBrief(records, draft, goal) {
  const area = Number(goal.area)
  if (!/^\d+(?:\.\d+)?$/.test(String(goal.area)) || !Number.isFinite(area) || area <= 0) {
    throw new Error('Enter a positive usable area in square feet.')
  }
  if (!Object.hasOwn(existingUses, goal.existingUse) || !Object.hasOwn(intendedUses, goal.intendedUse) ||
      !Object.hasOwn(priorities, goal.priority)) throw new Error('Choose a valid use and priority.')
  const previous = records.projects.find(project => project.id === draft.id)
  if ((previous?.revision ?? 0) !== draft.revision) {
    throw new Error('This brief changed or was deleted in another tab. Reopen it before saving.')
  }
  const normalized = {
    existingUse:goal.existingUse, intendedUse:goal.intendedUse, priority:goal.priority, area,
    notes:String(goal.notes || '').trim().slice(0,1000),
  }
  const oldGoal = previous ? {notes:'',...previous.goal} : null
  if (oldGoal && Object.entries(normalized).every(([key,value]) => oldGoal[key] === value)) {
    return {...records,active:previous.id}
  }
  const next = appendRevision(previous, {
    // Packet downloads and reviews can be recorded without advancing the revision.
    ...(previous ?? draft), revision:draft.revision + 1, goal:normalized,
    number:previous?.number ?? records.nextNumber ?? 1,
  })
  const projects = previous ? records.projects.map(project => project.id === next.id ? next : project) : [...records.projects, next]
  return {projects, active:next.id, nextNumber:previous ? records.nextNumber : next.number + 1}
}


export function updateProject(records, draft, mutate) {
  const previous = records.projects.find(project => project.id === draft.id)
  if (previous?.revision !== draft.revision) throw new Error('This brief changed or was deleted in another tab. Reopen it before saving.')
  const changed = mutate(previous)
  const next = changed.revision === previous.revision ? changed : appendRevision(previous, changed)
  return {...records,active:next.id,projects:records.projects.map(project => project.id === next.id ? next : project)}
}
