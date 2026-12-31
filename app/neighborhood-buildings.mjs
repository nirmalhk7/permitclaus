import { footprintIndex, footprintMatcher, ringBounds } from './footprint-overlap.mjs'
import { inside } from './polygon-ring.mjs'

// Index the current outlines in local meters so replacement is local even on dense blocks.
export function cityBuildings(legacy, profiles, parcel) {
  const index = footprintIndex()
  const onParcel = footprintMatcher(parcel)
  const components = parcel.length > 1 ? parcel.map(rings=>footprintMatcher([rings])) : []
  const mapped = profiles.map(feature=>{
    const bounds = ringBounds(feature.rings[0])
    const [left,top,right,bottom] = bounds
    const center = [(left+right)/2,(top+bottom)/2]
    const selected = onParcel(feature.rings,bounds)
    const item = {...feature,selected,center}
    index.add(bounds,item)
    return item
  })
  const remaining = []
  for (const block of legacy) {
    const bounds = ringBounds(block.rings[0])
    const [left,top,right,bottom] = bounds
    const center = [(left+right)/2,(top+bottom)/2]
    const selected = parcel.length ? onParcel(block.rings,bounds) : block.selected
    // A background replacement can use the fast center lookup. A candidate for
    // the selected parcel needs actual overlap before replacing its legacy outline.
    const candidates = selected ? index.overlapping(block.rings,bounds,parcel.length>0) : null
    const replaced = candidates ? selectedReplacement(candidates,block,center,parcel.length>0,components) :
      index.at(center)?.some(item=>containsCenter(item.rings,center))
    if (!replaced) remaining.push(selected === block.selected ? block : {...block,selected})
    else if (!parcel.length && candidates?.length === 1) candidates[0].selected = true
  }
  return [...remaining,...mapped]
}

// Finding nearby overlap is not enough to transfer a parcel identity. Without
// a boundary, several potential replacements also make the old height uncertain.
function selectedReplacement(candidates, block, center, hasParcel, components) {
  if (!hasParcel && candidates.length > 1) return true
  if (!containsCenter(block.rings,center)) return false
  return candidates.some(item=>containsCenter(item.rings,center) && sharesComponent(components,block,item))
}

function sharesComponent(components, block, item) {
  return !components.length || components.some(intersects=>intersects(block.rings) && intersects(item.rings))
}

function containsCenter(rings, point) {
  return inside(point,rings[0]) && !rings.slice(1).some(hole=>inside(point,hole))
}

export function buildingSelection(blocks, landmarkSelected) {
  const selected = blocks.filter(block=>block.selected)
  const count = selected.length+Number(landmarkSelected)
  return {heightBuilding:count === 1 ? selected[0] : undefined,multiple:count > 1}
}

export function usesDataSFHeight(block, section) {
  return block.dataSF === true && section.heightFromModel !== false
}
