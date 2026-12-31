import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildingMesh, buildingSections, buildingSelection, cityBuildings, isPyramid, pyramidCenter, pyramidGeometry, parcelOutline, parcelSurface, ringBounds, sampleGrid } from './neighborhood.mjs'
import { usesDataSFHeight } from './neighborhood-buildings.mjs'
import { gridScale, loadNeighborhoodData } from './neighborhood-data.mjs'

function facadeTexture() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 64
  const brush = tile.getContext('2d')
  brush.fillStyle = '#ffffff'
  brush.fillRect(0,0,64,64)
  brush.fillStyle = '#62778b'
  brush.fillRect(10,12,44,38)
  brush.fillStyle = '#97adbf'
  brush.fillRect(12,16,40,32)
  brush.fillStyle = '#bccbd7'
  brush.fillRect(12,16,40,9)
  brush.fillStyle = '#e7ebef'
  brush.fillRect(31,14,2,36)
  const texture = new THREE.CanvasTexture(tile)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function draw(canvas, place, boundary, buildings, details) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xeaf1fa)
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,1,2400)
  const renderer = new THREE.WebGLRenderer({canvas,antialias:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const controls = new OrbitControls(camera,canvas)
  controls.enablePan = false
  controls.minPolarAngle = 0.12
  controls.maxPolarAngle = 1.24
  controls.minZoom = 0.72
  controls.maxZoom = 8
  const light = new THREE.DirectionalLight(0xfff4df,2.35)
  light.position.set(-220,370,120)
  light.castShadow = true
  light.shadow.mapSize.set(2048,2048)
  Object.assign(light.shadow.camera,{left:-440,right:440,top:440,bottom:-440,far:1100})
  light.shadow.normalBias = 0.18
  scene.add(light,new THREE.HemisphereLight(0xe5efff,0xb8c8e9,1.85))
  // Local tangent plane, in meters. North points toward negative Z.
  const longitude = Number(place.longitude), latitude = Number(place.latitude)
  const east = Math.cos(latitude*Math.PI/180)*111320
  const north = 111000
  const point = ([lon,lat])=>[(lon-longitude)*east,(latitude-lat)*north]
  function polygonsInScene(geo) {
    const polygons = geo.type === 'Polygon' ? [geo.coordinates] : geo.coordinates
    return polygons.map(polygon=>polygon.map(ring=>ring.slice(0,-1).map(point)))
  }
  const elevation = (x,z)=>sampleGrid(details.heightAt,(longitude+x/east)*gridScale,(latitude-z/north)*gridScale)
  const origin = elevation(0,0)
  const hasTerrain = origin !== null
  const groundHeight = (x,z)=>hasTerrain ? (elevation(x,z) ?? origin)-origin : 0
  const groundGeometry = hasTerrain
    ? new THREE.PlaneGeometry(east*0.014,north*0.012,140,120)
    : new THREE.PlaneGeometry(3000,3000)
  groundGeometry.rotateX(-Math.PI/2)
  if (hasTerrain) {
    const vertices = groundGeometry.getAttribute('position')
    for (let i=0; i<vertices.count; i++) vertices.setY(i,groundHeight(vertices.getX(i),vertices.getZ(i)))
    groundGeometry.computeVertexNormals()
  }
  const ground = new THREE.Mesh(groundGeometry,new THREE.MeshStandardMaterial({color:0xd1dceb}))
  ground.receiveShadow = true
  scene.add(ground)
  if (!hasTerrain) {
    const grid = new THREE.GridHelper(1400,140,0xc2d1e4,0xc2d1e4)
    grid.position.y = 0.03
    scene.add(grid)
  }
  const features = details.features.map(feature=>{
    const ring = feature.ring.map(point)
    return {...feature,ring,bounds:ringBounds(ring)}
  })

  const focus = new THREE.Vector3()
  let span = 170
  const polygons = boundary ? polygonsInScene(boundary) : []
  if (boundary) {
    const lot = parcelSurface(polygons,groundHeight)
    lot.computeBoundingBox()
    lot.boundingBox.getCenter(focus)
    const size = lot.boundingBox.getSize(new THREE.Vector3())
    span = Math.max(span, Math.max(size.x,size.z)*1.95)
    const surface = new THREE.Mesh(lot,new THREE.MeshBasicMaterial({color:0x71bcff,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1}))
    const edge = new THREE.LineSegments(parcelOutline(polygons,groundHeight),new THREE.LineBasicMaterial({color:0x0045ef}))
    scene.add(surface,edge)
  }
  const selected = []
  const nearby = []
  const modelContributions = new Set()
  const facade = facadeTexture()
  let towerSelected = false
  let hasPyramid = false
  let hasBuildingDetail = false
  const legacy = []
  for (const building of buildings) {
    const {shape} = building
    const footprints = shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates
    for (const footprint of footprints) {
      if (isPyramid(building.mblr,footprint[0])) {
        hasPyramid = true
        towerSelected = building.mblr === 'SF'+place.parcel_number
        continue
      }
      const rings = footprint.map(ring=>ring.slice(0,-1).map(point))
      const selected = Boolean(place.parcel_number && building.mblr === 'SF'+place.parcel_number)
      legacy.push({rings,height:Number(building.hgt_median_m),selected,dataSF:true})
    }
  }
  const profiles = []
  for (const record of details.profiles) {
    const ring = record.ring.map(point)
    const [x,z,a,b] = ringBounds(ring)
    if (Math.hypot((x+a)/2,(z+b)/2)>375) continue
    if (record.id === 'w24222973-0') {
      hasPyramid = true
      towerSelected = place.parcel_number === '0207032'
      continue
    }
    profiles.push({...record,rings:[ring]})
  }
  if (hasPyramid) {
    const [x,z] = point(pyramidCenter)
    const base = groundHeight(x,z)
    const geometry = pyramidGeometry().translate(x,base,z)
    const material = new THREE.MeshStandardMaterial({color:0xfff6e5,map:facade})
    const mesh = new THREE.Mesh(geometry,material)
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    if (towerSelected) {
      focus.set(x,base+110,z)
      span = 315
    }
  }
  const blocks = cityBuildings(legacy,profiles,polygons)
  const {heightBuilding,multiple} = buildingSelection(blocks,towerSelected)
  let selectedHeight = 0
  const palette = {glass:0x9ac3db,brick:0xce9784,stone:0xe2d8c4,wood:0xd3bda2,concrete:0xc7cbd1}
  const neutrals = [0xece8e2,0xd5dfea,0xf4f4f2,0xddd9d3,0xcdd6de]
  for (const block of blocks) {
    const [x,z,a,b] = ringBounds(block.rings[0])
    const base = groundHeight((x+a)/2,(z+b)/2)
    const parts = block.selected ? selected : nearby
    const tint = new THREE.Color(block.selected ? 0xffffff :
      palette[block.material] ?? neutrals[Math.abs(Math.round(x*13+z*7))%neutrals.length])
    function addSection(section) {
      modelContributions.add(usesDataSFHeight(block,section))
      const lowest = Math.min(base,...section.rings[0].map(([x,z])=>groundHeight(x,z)))
      const grounded = section.minHeight > 0 ? section : {...section,minHeight:lowest-base}
      const geometry = buildingMesh(grounded,base)
      const colors = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count*3),3)
      for(let i=0;i<colors.count;i++) colors.setXYZ(i,tint.r,tint.g,tint.b)
      geometry.setAttribute('color',colors)
      parts.push(geometry)
      if (block === heightBuilding && section.height>selectedHeight) {
        selectedHeight = section.height
        if (selectedHeight>100) {
          focus.set((x+a)/2,base+selectedHeight*.43,(z+b)/2)
          span = Math.max(span,selectedHeight*1.2)
        }
      }
    }
    const sections = block.profile ? [] : buildingSections([block.rings],block.height,features)
    if (sections.some(section=>section.source==='osm')) {
      hasBuildingDetail = true
      sections.forEach(addSection)
    } else if (block.tiers) {
      addSection({...block,height:block.tiers[0][0],levels:undefined})
      block.tiers.forEach(([minHeight,contours],i)=>{
        const height = block.tiers[i+1]?.[0] ?? block.height
        for (const contour of contours) addSection({rings:[contour.map(point)],height,minHeight})
      })
    } else addSection(block)
  }
  hasBuildingDetail ||= profiles.length>0
  const stats = {count:blocks.length+Number(hasPyramid),selectedHeight,multiple,hasDataSF:modelContributions.has(true),hasLidar:profiles.some(row=>row.lidar)}
  function addBlocks(parts,color,stroke) {
    if (!parts.length) return
    const geometry = mergeGeometries(parts)
    parts.forEach(part=>part.dispose())
    const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,map:facade,vertexColors:true}))
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh,new THREE.LineSegments(new THREE.EdgesGeometry(geometry,25),
      new THREE.LineBasicMaterial({color:stroke,transparent:true,opacity:0.36})))
  }
  addBlocks(nearby,0xffffff,0x8499b6)
  addBlocks(selected,0x1664fa,0x0737b6)
  if (!selected.length && !towerSelected) {
    const pin = new THREE.Mesh(new THREE.SphereGeometry(3),new THREE.MeshBasicMaterial({color:0x165de4,depthTest:false}))
    pin.position.y = 3
    pin.renderOrder = 2
    scene.add(pin)
  }
  controls.target.copy(focus)
  const offset = towerSelected ? new THREE.Vector3(698,570,-572) : new THREE.Vector3(435,685,665)
  camera.position.copy(focus).add(offset)
  controls.update()
  const render = ()=>renderer.render(scene,camera)
  const resize = new ResizeObserver(()=>{
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const units = span / Math.min(w,h)
    Object.assign(camera,{left:-w*units/2,right:w*units/2,top:h*units/2,bottom:-h*units/2})
    camera.updateProjectionMatrix()
    renderer.setSize(w,h,false)
    render()
  })
  resize.observe(canvas)
  controls.addEventListener('change',render)
  function rotate(event) {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return
    event.preventDefault()
    const angle = event.key === 'ArrowRight' ? 0.25 : -0.25
    camera.position.sub(focus).applyAxisAngle(camera.up,angle).add(focus)
    controls.update()
  }
  canvas.addEventListener('keydown',rotate)
  function dispose() {
    canvas.removeEventListener('keydown',rotate)
    resize.disconnect()
    controls.dispose()
    scene.traverse(object=>{
      object.geometry?.dispose()
      object.material?.dispose()
    })
    facade.dispose()
    light.shadow.dispose()
    renderer.dispose()
  }
  return {dispose,hasTerrain,hasBuildingDetail,hasPyramid,stats}
}

async function loadBuildings(query, signal) {
  const response = await fetch('/api/buildings?'+query,{signal})
  if (!response.ok) return null
  const rows = await response.json()
  return Array.isArray(rows) ? rows : null
}

export default function Neighborhood({place,boundary}) {
  const canvas = useRef(null)
  const [neighborhood,setNeighborhood] = useState(null)
  const [sources,setSources] = useState(null)
  const [message,setMessage] = useState('Loading building footprints…')
  useEffect(()=>{
    const controller = new AbortController()
    async function load() {
      const {signal} = controller
      const query = new URLSearchParams({lat:place.latitude,lon:place.longitude})
      const [buildings,details] = await Promise.all([
        loadBuildings(query,signal).catch(() => null),
        loadNeighborhoodData(place,signal)
      ])
      if (signal.aborted) return
      if (buildings?.length || details.profiles.length) {
        setNeighborhood({place,buildings:buildings ?? [],details})
      } else {
        setMessage(buildings ? 'No nearby building data. Try Aerial.' : 'Building data unavailable. Try Aerial.')
      }
    }
    load().catch(() => {
      if (!controller.signal.aborted) setMessage('Building data unavailable. Try Aerial.')
    })
    return ()=>controller.abort()
  },[place])
  useEffect(()=>{
    if (neighborhood?.place !== place) return
    try {
      const {dispose,hasTerrain,hasBuildingDetail,hasPyramid,stats} = draw(canvas.current,place,boundary,neighborhood.buildings,neighborhood.details)
      setSources({place,hasTerrain,hasBuildingDetail,hasPyramid,stats})
      setMessage('')
      return dispose
    } catch {
      setMessage('3D unavailable in this browser. Try Aerial.')
    }
  },[neighborhood,boundary,place])
  return <div className="neighborhood">
    <canvas ref={canvas} tabIndex={0} aria-label="3D neighborhood"/>
    {message && <p role="status">{message}</p>}
    {!message && sources?.place === place && <div className="legend">
      <strong>{sources.stats.count} buildings</strong> · Drag to orbit · Scroll or pinch to zoom<br/>
      {sources.stats.selectedHeight>0 && <>Selected height ≈ {Math.round(sources.stats.selectedHeight)} m · </>}
      {sources.stats.multiple && <>Multiple building footprints match this parcel · </>}
      Approximate heights · {sources.hasTerrain ? <a href="https://www.usgs.gov/3d-elevation-program/about-3dep-products-services">USGS terrain</a> : 'Flat ground'}
      {sources.stats.hasDataSF && <> · <a href="https://data.sf.gov/d/ynuv-fyni">DataSF 2010 model</a></>}
      {sources.hasPyramid && <> · <a href="https://ntrs.nasa.gov/api/citations/19730005703/downloads/19730005703.pdf#page=18">Transamerica Pyramid · 853 ft</a></>}
      {sources.stats.hasLidar && <> · <a href="https://doi.org/10.5281/zenodo.15443630">LiDAR · K. Kabasares</a></>}
      {' · '}Illustrative façades
      {sources.hasBuildingDetail && <> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></>}
    </div>}
  </div>
}
