import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function draw(canvas, place, boundary, buildings) {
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
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000,3000),new THREE.MeshStandardMaterial({color:0xd1dceb}))
  ground.rotation.x = -Math.PI/2
  ground.receiveShadow = true
  scene.add(ground)
  const grid = new THREE.GridHelper(1400,140,0xc2d1e4,0xc2d1e4)
  grid.position.y = 0.03
  scene.add(grid)

  // Local tangent plane, in meters. North points toward negative Z.
  const east = Math.cos(place.latitude*Math.PI/180)*111320
  const point = ([lon,lat])=>new THREE.Vector2((lon-place.longitude)*east,(lat-place.latitude)*111000)
  function shapes(geo) {
    const polygons = geo.type === 'Polygon' ? [geo.coordinates] : geo.coordinates
    return polygons.map(([ring,...holes])=>{
      const shape = new THREE.Shape(ring.map(point))
      shape.holes = holes.map(hole=>new THREE.Path(hole.map(point)))
      return shape
    })
  }

  const focus = new THREE.Vector3()
  let span = 170
  if (boundary) {
    const lot = new THREE.ShapeGeometry(shapes(boundary))
    lot.rotateX(-Math.PI/2)
    lot.computeBoundingBox()
    lot.boundingBox.getCenter(focus)
    const size = lot.boundingBox.getSize(new THREE.Vector3())
    span = Math.max(span, Math.max(size.x,size.z)*1.95)
    const surface = new THREE.Mesh(lot,new THREE.MeshBasicMaterial({color:0x71bcff}))
    surface.position.y = 0.15
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(lot),new THREE.LineBasicMaterial({color:0x0045ef}))
    edge.position.y = 0.2
    scene.add(surface,edge)
  }
  const selected = []
  const nearby = []
  for (const building of buildings) {
    const geometry = new THREE.ExtrudeGeometry(shapes(building.shape),{
      depth:Number(building.hgt_median_m),bevelEnabled:false
    })
    geometry.rotateX(-Math.PI/2)
    if (place.parcel_number && building.mblr === 'SF'+place.parcel_number) selected.push(geometry)
    else nearby.push(geometry)
  }
  function addBlocks(parts,color,stroke) {
    if (!parts.length) return
    const geometry = mergeGeometries(parts)
    parts.forEach(part=>part.dispose())
    const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color}))
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh,new THREE.LineSegments(new THREE.EdgesGeometry(geometry,25),
      new THREE.LineBasicMaterial({color:stroke,transparent:true,opacity:0.36})))
  }
  addBlocks(nearby,0xf3f6ff,0x8499b6)
  addBlocks(selected,0x1664fa,0x0737b6)
  if (!selected.length) {
    const pin = new THREE.Mesh(new THREE.SphereGeometry(3),new THREE.MeshBasicMaterial({color:0x165de4,depthTest:false}))
    pin.position.y = 3
    pin.renderOrder = 2
    scene.add(pin)
  }
  controls.target.copy(focus)
  camera.position.copy(focus).add(new THREE.Vector3(435,685,665))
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
  return ()=>{
    canvas.removeEventListener('keydown',rotate)
    resize.disconnect()
    controls.dispose()
    scene.traverse(object=>{
      object.geometry?.dispose()
      object.material?.dispose()
    })
    light.shadow.dispose()
    renderer.dispose()
  }
}

export default function Neighborhood({place,boundary}) {
  const canvas = useRef(null)
  const [buildings,setBuildings] = useState([])
  const [message,setMessage] = useState('Loading building footprints…')
  useEffect(()=>{
    const controller = new AbortController()
    async function load() {
      try {
        const query = new URLSearchParams({lat:place.latitude,lon:place.longitude})
        const response = await fetch('/api/buildings?'+query,{signal:controller.signal})
        const rows = await response.json()
        if (!response.ok) throw new Error()
        if (rows.length) setBuildings(rows)
        else setMessage('No nearby building data. Try Aerial.')
      } catch {
        if (!controller.signal.aborted) setMessage('Building data unavailable. Try Aerial.')
      }
    }
    load()
    return ()=>controller.abort()
  },[place])
  useEffect(()=>{
    if (!buildings.length) return
    try {
      const dispose = draw(canvas.current,place,boundary,buildings)
      setMessage('')
      return dispose
    } catch {
      setMessage('3D unavailable in this browser. Try Aerial.')
    }
  },[buildings,boundary,place])
  return <div className="neighborhood">
    <canvas ref={canvas} tabIndex={0} aria-label="3D neighborhood"/>
    {message ? <p role="status">{message}</p> : <div className="legend">
      <strong>{buildings.length} buildings</strong> · Drag to orbit · Scroll or pinch to zoom<br/>
      Approximate heights · <a href="https://data.sf.gov/d/ynuv-fyni">DataSF 2010 model</a>
    </div>}
  </div>
}
