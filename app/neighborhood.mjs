import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const blockSize = 100
export const gridScale = 10000

export function sampleGrid(heightAt, x, y) {
  if (Math.abs(x - Math.round(x)) < 1e-7) x = Math.round(x)
  if (Math.abs(y - Math.round(y)) < 1e-7) y = Math.round(y)
  const left = Math.floor(x)
  const bottom = Math.floor(y)
  const right = Math.ceil(x)
  const top = Math.ceil(y)
  const southwest = heightAt(left,bottom)
  const southeast = heightAt(right,bottom)
  const northwest = heightAt(left,top)
  const northeast = heightAt(right,top)
  if (!Number.isFinite(southwest) || !Number.isFinite(southeast) ||
      !Number.isFinite(northwest) || !Number.isFinite(northeast)) return null
  const east = x - left
  const north = y - bottom
  return (southwest*(1-east) + southeast*east)*(1-north)
    + (northwest*(1-east) + northeast*east)*north
}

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

function inside(point, ring) {
  const x = point[0], z = point[1]
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j=i++) {
    const a = ring[i][0], b = ring[i][1]
    const c = ring[j][0], d = ring[j][1]
    if ((b > z) !== (d > z) && x < a + (c-a)*(z-b)/(d-b)) hit = !hit
  }
  return hit
}

function overlaps([a,b,c,d],[e,f,g,h]) {
  return a < g && c > e && b < h && d > f
}

// Local-meter cells prune candidates before the exact overlap and coverage tests.
export function indexBuildingFeatures(features) {
  if (features.length <= 32) return () => features

  const cells = new Map()
  const unindexed = []

  function cellsForBounds(bounds) {
    const [west,south,east,north] = bounds.map(value=>Math.floor(value/30))
    if (![west,south,east,north].every(Number.isSafeInteger) ||
        west > east || south > north || (east-west+1)*(north-south+1) > 256) return null
    const keys = []
    for (let x=west; x<=east; x++) {
      for (let z=south; z<=north; z++) keys.push(x+','+z)
    }
    return keys
  }

  features.forEach((feature,index)=>{
    const keys = cellsForBounds(feature.bounds ?? ringBounds(feature.ring))
    if (!keys) {
      unindexed.push(index)
      return
    }
    for (const key of keys) {
      if (!cells.has(key)) cells.set(key,[])
      cells.get(key).push(index)
    }
  })
  return bounds=>{
    const keys = cellsForBounds(bounds)
    if (!keys) return features
    const candidates = new Set(unindexed)
    for (const key of keys) {
      for (const index of cells.get(key) ?? []) candidates.add(index)
    }
    // Multi-part buildings keep source order, even if parts span different cells.
    return [...candidates].sort((a,b)=>a-b).map(index=>features[index])
  }
}

function rectangle(ring) {
  if (ring.length !== 4) return null
  for (let index = 0; index < 4; index++) {
    const [x,z] = ring[index]
    const [a,b] = ring[(index+1)%4]
    const [c,d] = ring[(index+3)%4]
    const alignment = Math.abs((a-x)*(c-x)+(b-z)*(d-z))/Math.hypot(a-x,b-z)/Math.hypot(c-x,d-z)
    if (!(alignment < 0.18)) return null
  }
  return ring
}

function midpoint([x,z],[a,b]) {
  return [(x+a)/2,(z+b)/2]
}

function section(feature, fallbackHeight) {
  const height = feature.height ?? fallbackHeight
  const roof = feature.roof
  return {
    rings:[feature.ring],
    height,
    source:'osm',
    minHeight:feature.minHeight ?? 0,
    roof:roof && roof.height < height-(feature.minHeight ?? 0) && rectangle(feature.ring) ? roof : null
  }
}

function coverage(samples,features) {
  let count = 0
  for (const point of samples) {
    for (const feature of features) {
      if (inside(point,feature.ring)) {
        count++
        break
      }
    }
  }
  return count/samples.length
}

export function buildingSections(polygons, cityHeight, features) {
  const [rings] = polygons
  const fallback = polygons.map(rings=>({rings,height:cityHeight}))
  if (polygons.length !== 1 || rings.length !== 1) return fallback
  const [ring] = rings
  const bounds = ringBounds(ring)
  const candidates = features.filter(feature=>overlaps(bounds,feature.bounds ?? ringBounds(feature.ring)))
  if (!candidates.length) return fallback

  const [west,south,east,north] = bounds
  const samples = []
  for (let column=0; column<10; column++) {
    for (let row=0; row<10; row++) {
      const point = [west+(east-west)*(column+0.5)/10,south+(north-south)*(row+0.5)/10]
      if (inside(point,ring)) samples.push(point)
    }
  }
  if (!samples.length) return fallback
  const contained = ({ring:part})=>part.every(point=>inside(point,ring) ||
    ring.some(([x,z],index)=>{
      const [a,b] = ring[(index+1)%ring.length]
      const scale = (a-x)**2 + (b-z)**2
      if (!scale) return false
      const position = Math.max(0,Math.min(1,((point[0]-x)*(a-x)+(point[1]-z)*(b-z))/scale))
      return Math.hypot(point[0]-x-position*(a-x),point[1]-z-position*(b-z)) < 0.6
    }))

  const parts = candidates.filter(feature=>feature.part && contained(feature))
  if (parts.length > 1 && coverage(samples,parts) >= 0.85) return parts.map(feature=>section(feature,cityHeight))
  const outlines = candidates.filter(feature=>!feature.part && contained(feature) && coverage(samples,[feature]) >= 0.85)
  if (outlines.length !== 1) return fallback
  const result = section(outlines[0],cityHeight)
  return result.roof || outlines[0].height != null ? [result] : fallback
}

function shape([ring,...holes]) {
  const points = ring=>ring.map(([x,z])=>new THREE.Vector2(x,-z))
  const outline = new THREE.Shape(points(ring))
  outline.holes = holes.map(ring=>new THREE.Path(points(ring)))
  return outline
}

function triangles(positions) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.computeVertexNormals()
  return geometry
}

function roofGeometry(ring, eaves, peak, roof) {
  const distance = ([x,z],[a,b])=>Math.hypot(a-x,b-z)
  const corners = distance(ring[0],ring[1]) >= distance(ring[1],ring[2]) ? ring : [...ring.slice(1),ring[0]]
  const [a,b,c,d] = corners
  const [left,right] = [midpoint(a,d),midpoint(b,c)]
  const [cx,cz] = midpoint(left,right)
  const elevation = ([x,z],y)=>[x,y,z]
  const inset = roof.shape === 'hipped' ? Math.min(0.5,distance(a,d)/2/distance(left,right)) : 0
  const ridgeLeft = [left[0]+(right[0]-left[0])*inset,left[1]+(right[1]-left[1])*inset]
  const ridgeRight = [right[0]+(left[0]-right[0])*inset,right[1]+(left[1]-right[1])*inset]
  const [A,B,C,D] = corners.map(point=>elevation(point,eaves))
  const L = elevation(ridgeLeft,peak)
  const R = elevation(ridgeRight,peak)
  const positions = []
  function face(u,v,w) {
    const normal = new THREE.Vector3().fromArray(v).sub(new THREE.Vector3().fromArray(u))
      .cross(new THREE.Vector3().fromArray(w).sub(new THREE.Vector3().fromArray(u)))
    if (normal.lengthSq() < 1e-10) return
    const outward = normal.y || normal.x*((u[0]+v[0]+w[0])/3-cx) + normal.z*((u[2]+v[2]+w[2])/3-cz)
    positions.push(...u,...(outward >= 0 ? v : w),...(outward >= 0 ? w : v))
  }
  face(A,B,R)
  face(A,R,L)
  face(D,C,R)
  face(D,R,L)
  face(A,D,L)
  face(B,C,R)
  return triangles(positions)
}

export function buildingMesh(section, ground) {
  const {rings,height,minHeight=0,roof,levels,profile} = section
  if (profile) return towerMesh(section,ground)
  const ridge = roof && ['gabled','hipped'].includes(roof.shape) && rings.length===1 && rectangle(rings[0])
  const eaves = height - (ridge ? roof.height : 0)
  const body = new THREE.ExtrudeGeometry(shape(rings),{depth:eaves-minHeight,bevelEnabled:false})

  body.rotateX(-Math.PI/2)
  body.translate(0,ground+minHeight,0)
  facadeCoordinates(body,ground+minHeight,eaves-minHeight,levels)
  if (!ridge) return body
  const top = roofGeometry(ridge,ground+eaves,ground+height,roof)
  plainSurface(top)
  const result = mergeGeometries([body,top])
  body.dispose()
  top.dispose()
  return result
}

export function parcelSurface(polygons, height) {
  const footprint = new THREE.ShapeGeometry(polygons.map(shape))
  const vertices = footprint.getAttribute('position')
  const positions = []
  function drape(a,b,c) {
    if ([ [a,b],[b,c],[c,a] ].some(([[x,z],[u,v]])=>Math.hypot(x-u,z-v)>6)) {
      const [ab,bc,ca] = [midpoint(a,b),midpoint(b,c),midpoint(c,a)]
      drape(a,ab,ca)
      drape(ab,b,bc)
      drape(ca,bc,c)
      drape(ab,bc,ca)
      return
    }
    for (const [x,z] of [a,b,c]) positions.push(x,height(x,z)+0.15,z)
  }
  for (let i=0; i<footprint.index.count; i+=3) {
    const points = [0,1,2].map(offset=>{
      const index = footprint.index.getX(i+offset)
      return [vertices.getX(index),-vertices.getY(index)]
    })
    drape(...points)
  }
  footprint.dispose()
  return triangles(positions)
}

export function parcelOutline(polygons, height) {
  const positions = []
  for (const ring of polygons.flat()) {
    for (let i=0; i<ring.length; i++) {
      const [x,z] = ring[i]
      const [a,b] = ring[(i+1)%ring.length]
      const steps = Math.ceil(Math.hypot(a-x,b-z)/4)
      for (let j=0; j<steps; j++) {
        for (const fraction of [j/steps,(j+1)/steps]) {
          const east = x+(a-x)*fraction, north = z+(b-z)*fraction
          positions.push(east,height(east,north)+0.45,north)
        }
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
}

function plainSurface(geometry) {
  const uv = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count*2),2)
  geometry.setAttribute('uv',uv)
  return uv
}

// One texture repeat per illustrative window bay. Keep horizontal faces solid.
function facadeCoordinates(geometry,base,height,levels) {
  const uv = plainSurface(geometry)
  if (height < 3) return
  const {position,normal} = geometry.attributes
  const floors = levels || Math.round(height / (height > 20 ? 3.8 : 3.25))
  for (let i=0; i<position.count; i++) {
    if (Math.abs(normal.getY(i)) > 0.2) continue
    const along = position.getX(i)*normal.getZ(i)-position.getZ(i)*normal.getX(i)
    uv.setXY(i,along/2.6,(position.getY(i)-base)*floors/height)
  }
}

export const pyramidCenter = [-122.40279,37.79517]

export function isPyramid(parcel,ring) {
  return parcel === 'SF0207032' && inside(pyramidCenter,ring)
}

// Approximate envelope. NASA figure 2-3 gives 853 ft overall, a 212 ft
// spire and 145 ft square at floor five. Wings and trusses are illustrative.
// https://ntrs.nasa.gov/api/citations/19730005703/downloads/19730005703.pdf#page=18
export function pyramidGeometry() {
  const parts = []
  function add(geometry) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry
    plainSurface(flat)
    parts.push(flat)
    return flat
  }
  function box(width,height,depth,x,y,z) {
    return add(new THREE.BoxGeometry(width,height,depth).translate(x,y,z))
  }
  function beam(start,end,width) {
    const delta = end.clone().sub(start)
    const center = start.clone().lerp(end,0.5)
    const orientation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize())
    const geometry = new THREE.BoxGeometry(width,start.distanceTo(end),width)
    add(geometry.applyQuaternion(orientation).translate(center.x,center.y,center.z))
  }
  const crown = 641*0.3048
  const tip = 853*0.3048
  const base = 145*0.3048/2
  const radius = y=>base*(tip-y)/(tip-16)
  const lobby = box(34,19,34,0,6.5,0)
  facadeCoordinates(lobby,0,16)
  for (const side of [-1,1]) {
    const wing = box(6,65,8,side*13,145,0)
    facadeCoordinates(wing,112.5,65)
  }
  for (let side=0; side<4; side++) {
    const point = (x,y,z)=>new THREE.Vector3(x,y,z).applyAxisAngle(new THREE.Vector3(0,1,0),side*Math.PI/2)
    for (let i=0;i<6;i++) {
      const x = (i-3)*base/3
      const foot = point(x+base/6,-2,24)
      beam(foot,point(x,16,base),1.25)
      beam(foot,point(x+base/3,16,base),1.25)
    }
    function panel(bottom,top) {
      const a = radius(bottom), b = radius(top)
      const corners = [point(-a,bottom,a),point(a,bottom,a),point(b,top,b),point(-b,top,b)]
      const geometry = add(triangles([0,1,2,0,2,3].flatMap(i=>corners[i].toArray())))
      if (top <= crown) facadeCoordinates(geometry,bottom,top-bottom)
    }
    panel(16,crown)
    panel(crown,tip)
    for (let i=-5;i<=5;i++) {
      beam(point(i*base/5,16,base),point(i*radius(crown)/5,crown,radius(crown)),0.36)
    }
    beam(point(radius(crown),crown,radius(crown)),point(0,tip-0.05,0),0.32)
  }
  const result = mergeGeometries(parts)
  parts.forEach(part=>part.dispose())
  return result.rotateY(-0.16)
}

// Index the current outlines in local meters so replacement is local even on dense blocks.
export function cityBuildings(legacy, profiles, parcel) {
  const cells = new Map()
  const key = ([x,z])=>Math.floor(x/30)+','+Math.floor(z/30)
  const contains = (rings,point)=>inside(point,rings[0]) && !rings.slice(1).some(hole=>inside(point,hole))
  const mapped = profiles.map(feature=>{
    const [left,top,right,bottom] = ringBounds(feature.rings[0])
    const center = [(left+right)/2,(top+bottom)/2]
    const selected = parcel.some(rings=>contains(rings,center))
    const item = {...feature,selected,center}
    for(let x=Math.floor(left/30);x<=Math.floor(right/30);x++) {
      for(let z=Math.floor(top/30);z<=Math.floor(bottom/30);z++) {
        const cell = x+','+z
        if(!cells.has(cell)) cells.set(cell,[])
        cells.get(cell).push(item)
      }
    }
    return item
  })
  const remaining = legacy.filter(block=>{
    const [left,top,right,bottom] = ringBounds(block.rings[0])
    const center = [(left+right)/2,(top+bottom)/2]
    const matches = cells.get(key(center))?.filter(item=>contains(item.rings,center))
    if (!matches?.length) return true
    if (block.selected && !parcel.length) matches.forEach(item=>item.selected=true)
    return false
  })
  return [...remaining,...mapped]
}

function towerMesh({rings,profile,levels,height,minHeight=0},ground) {
  const ring = rings[0]
  const [left,top,right,bottom] = ringBounds(ring)
  const cx = (left+right)/2, cz = (top+bottom)/2
  const positions = []
  const outline = scale=>ring.map(([x,z])=>[cx+(x-cx)*scale,cz+(z-cz)*scale])
  const clockwise = THREE.ShapeUtils.isClockWise(ring.map(([x,z])=>new THREE.Vector2(x,z)))
  let lower = minHeight
  let previous = ring
  for (const [upper,scale] of profile.slice(1)) {
    const next = outline(scale)
    for(let i=0;i<ring.length;i++) {
      const j = (i+1)%ring.length
      const vertex = ([x,z],y)=>[x,y+ground,z]
      const a = vertex(previous[i],lower), b = vertex(previous[j],lower)
      const c = vertex(next[j],upper), d = vertex(next[i],upper)
      for(const point of clockwise ? [a,b,c,a,c,d] : [a,c,b,a,d,c]) positions.push(...point)
    }
    previous = next
    lower = upper
  }
  const walls = triangles(positions)
  facadeCoordinates(walls,ground,height,levels)
  const cap = new THREE.ShapeGeometry(shape([previous])).toNonIndexed()
  cap.rotateX(-Math.PI/2).translate(0,ground+height,0)
  plainSurface(cap)
  const result = mergeGeometries([walls,cap])
  walls.dispose()
  cap.dispose()
  return result
}

// Keep EdgesGeometry's four-decimal welding and traversal order. Reuse a
// vertex ID instead of allocating forward and reverse strings for every edge.
export function buildingEdges(geometry) {
  const position = geometry.attributes.position
  const stride = position.count
  if (geometry.index || !Number.isSafeInteger(stride*stride)) return new THREE.EdgesGeometry(geometry,25)

  const ids = new Map()
  function vertexId({x,y,z}) {
    const key = Math.round(x*1e4)+','+Math.round(y*1e4)+','+Math.round(z*1e4)
    if (!ids.has(key)) ids.set(key,ids.size)
    return ids.get(key)
  }

  const threshold = Math.cos(THREE.MathUtils.DEG2RAD*25)
  const edges = new Map()
  const lines = []
  function emit(a,b) {
    lines.push(position.getX(a),position.getY(a),position.getZ(a),
      position.getX(b),position.getY(b),position.getZ(b))
  }
  function visit(a,b,start,end,normal) {
    const reverse = end*stride+start
    const sibling = edges.get(reverse)
    if (sibling) {
      if (normal.dot(sibling.normal) <= threshold) emit(a,b)
      // A matched pair stays reserved for duplicate and non-manifold faces.
      edges.set(reverse,null)
    } else {
      const key = start*stride+end
      if (!edges.has(key)) edges.set(key,{a,b,normal})
    }
  }

  const triangle = new THREE.Triangle()
  for (let i=0; i<stride; i+=3) {
    const a = vertexId(triangle.a.fromBufferAttribute(position,i))
    const b = vertexId(triangle.b.fromBufferAttribute(position,i+1))
    const c = vertexId(triangle.c.fromBufferAttribute(position,i+2))
    if (a===b || b===c || c===a) continue
    const normal = triangle.getNormal(new THREE.Vector3())
    visit(i,i+1,a,b,normal)
    visit(i+1,i+2,b,c,normal)
    visit(i+2,i,c,a,normal)
  }
  for (const edge of edges.values()) {
    if (edge) emit(edge.a,edge.b)
  }
  return new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(lines,3))
}
