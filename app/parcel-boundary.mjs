import { inside } from './polygon-ring.mjs'

function finitePosition(point) {
  return Array.isArray(point) && point.length >= 2 && point.slice(0,2).every(Number.isFinite)
}

function turn([a,b],[c,d],[x,y]) {
  return Math.sign((c-a)*(y-b)-(d-b)*(x-a))
}

function crosses(a,b,c,d) {
  const first = turn(a,b,c)*turn(a,b,d)
  const second = turn(c,d,a)*turn(c,d,b)
  return first < 0 && second < 0
}

function crossesItself(ring) {
  for (let i=0; i<ring.length-3; i++) {
    for (let j=i+2; j<ring.length-1; j++) {
      if (crosses(ring[i],ring[i+1],ring[j],ring[j+1])) return true
    }
  }
  return false
}

function crossesRing(first, second) {
  for (let i=1; i<first.length; i++) {
    for (let j=1; j<second.length; j++) {
      if (crosses(first[i-1],first[i],second[j-1],second[j])) return true
    }
  }
  return false
}

function between(value, a, b) {
  return value >= Math.min(a,b) && value <= Math.max(a,b)
}

function ringLocation(point, ring) {
  const [x,y] = point
  for (let i=1; i<ring.length; i++) {
    const a = ring[i-1], b = ring[i]
    if (turn(a,b,point) === 0 && between(x,a[0],b[0]) && between(y,a[1],b[1])) return 0
  }
  return inside(point,ring) ? 1 : -1
}

function holeWithin(hole, exterior) {
  const locations = hole.slice(0,-1).map(point=>ringLocation(point,exterior))
  return locations.includes(1) && !locations.includes(-1) && !crossesRing(hole,exterior)
}

function closedRing(ring) {
  if (!Array.isArray(ring) || ring.length < 4 || !ring.every(finitePosition)) return false
  const [x,y] = ring[0]
  const [endX,endY] = ring.at(-1)
  if (x !== endX || y !== endY) return false
  const area = ring.slice(1).reduce((sum,[a,b],index)=>{
    const [c,d] = ring[index]
    return sum+(c-x)*(b-y)-(a-x)*(d-y)
  },0)
  return area !== 0 && !crossesItself(ring)
}

function polygonRings(polygon) {
  if (!Array.isArray(polygon) || !polygon.length || !polygon.every(closedRing)) return false
  const [exterior,...holes] = polygon
  return holes.every((hole,index)=>holeWithin(hole,exterior) &&
    !holes.slice(0,index).some(previous=>crossesRing(hole,previous) || ringLocation(hole[0],previous) === 1 || ringLocation(previous[0],hole) === 1))
}

export function parcelBoundary(shape) {
  if (shape?.type === 'Polygon') return polygonRings(shape.coordinates) ? shape : null
  if (shape?.type !== 'MultiPolygon' || !Array.isArray(shape.coordinates)) return null
  return shape.coordinates.length && shape.coordinates.every(polygonRings) ? shape : null
}
