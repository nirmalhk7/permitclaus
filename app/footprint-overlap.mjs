import { ShapeUtils, Vector2 } from 'three'

export function ringBounds(ring) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity
  for (const [x,z] of ring) {
    west = Math.min(west,x)
    east = Math.max(east,x)
    south = Math.min(south,z)
    north = Math.max(north,z)
  }
  return [west,south,east,north]
}

export function overlaps([a,b,c,d],[e,f,g,h]) {
  return a < g && c > e && b < h && d > f
}

function triangulate([outline,...holes]) {
  const points = ring => ring.map(([x,z])=>new Vector2(x,z))
  const boundary = points(outline)
  const cutouts = holes.map(points)
  const faces = ShapeUtils.triangulateShape(boundary,cutouts)
  const vertices = boundary.concat(...cutouts)
  return faces.map(face=>face.map(index=>vertices[index]))
}

// Triangles have positive shared area exactly when neither has an edge that separates
// their interiors. The tolerance is a distance in the local meter plane.
function separates([a,b,c], other) {
  const dx = b.x-a.x, dz = b.y-a.y
  const cross = point => dx*(point.y-a.y)-dz*(point.x-a.x)
  const side = Math.sign(cross(c))
  const tolerance = 1e-8*Math.hypot(dx,dz)
  return other.every(point=>side*cross(point)<=tolerance)
}

function onOppositeSides(triangle, other) {
  const [a,b,c] = triangle
  return separates(triangle,other) || separates([b,c,a],other) || separates([c,a,b],other)
}

export function footprintMatcher(polygons) {
  if (!polygons.length) return ()=>false
  const parcels = polygons.map(rings=>({rings,bounds:ringBounds(rings[0] ?? []),triangles:undefined}))
  return (rings, bounds = ringBounds(rings[0] ?? [])) => {
    let building
    return parcels.some(parcel=>{
      if (!overlaps(parcel.bounds,bounds)) return false
      parcel.triangles ??= triangulate(parcel.rings)
      building ??= triangulate(rings)
      return parcel.triangles.some(a=>building.some(b=>!onOppositeSides(a,b) && !onOppositeSides(b,a)))
    })
  }
}

// Use the same local cells for point lookups and for all potential replacements
// of a selected legacy footprint, including replacements on opposite sides.
export function footprintIndex() {
  const columns = new Map()
  return {
    add([left,top,right,bottom], item) {
      for (let x=Math.floor(left/30); x<=Math.floor(right/30); x++) {
        let rows = columns.get(x)
        if (!rows) columns.set(x,rows=new Map())
        for (let z=Math.floor(top/30); z<=Math.floor(bottom/30); z++) {
          const entries = rows.get(z)
          if (entries) entries.push(item)
          else rows.set(z,[item])
        }
      }
    },
    at([x,z]) {
      return columns.get(Math.floor(x/30))?.get(Math.floor(z/30))
    },
    overlapping(rings, [left,top,right,bottom], requireSelected) {
      const entries = new Set()
      for (let x=Math.floor(left/30); x<=Math.floor(right/30); x++) {
        const rows = columns.get(x)
        if (!rows) continue
        for (let z=Math.floor(top/30); z<=Math.floor(bottom/30); z++) rows.get(z)?.forEach(item=>entries.add(item))
      }
      const overlapsBuilding = footprintMatcher([rings])
      return [...entries].filter(item=>(item.selected || !requireSelected) && overlapsBuilding(item.rings))
    },
  }
}
