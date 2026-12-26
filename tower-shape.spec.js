import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as model from './app/neighborhood.mjs'

test.use({launchOptions:{executablePath:process.env.PERMIT_CHROMIUM}, channel: process.env.PERMIT_CHROMIUM ? undefined : 'chrome'})

const records = JSON.parse(gunzipSync(readFileSync('public/neighborhood-data/profiles/-12240_3778.json.gz')))
const tower = records.find(record => record.id === 'w431972186-0')
const origin = tower.ring[0]
const ring = tower.ring.map(([lon,lat]) => [(lon-origin[0])*Math.cos(origin[1]*Math.PI/180)*111320,(origin[1]-lat)*111000])

async function silhouette(page, profile) {
  const geometry = model.buildingMesh({rings:[ring],height:tower.height,profile},0)
  const positions = [...geometry.attributes.position.array]
  geometry.dispose()
  await page.route('https://fixture.invalid/**', route => {
    const file = new URL(route.request().url()).pathname.slice(1)
    return route.fulfill({path:'node_modules/three/build/'+file,contentType:'text/javascript'})
  })
  await page.goto('about:blank')
  return page.evaluate(async vertices => {
    const THREE = await import('https://fixture.invalid/three.module.js')
    const canvas = document.createElement('canvas'); document.body.append(canvas)
    const renderer = new THREE.WebGLRenderer({canvas,antialias:false,preserveDrawingBuffer:true})
    renderer.setSize(500,500)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
    const scene = new THREE.Scene(); scene.background = new THREE.Color('white')
    scene.add(new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:'black',side:THREE.DoubleSide})))
    geometry.computeBoundingBox(); const box=geometry.boundingBox; const center=box.getCenter(new THREE.Vector3())
    const width=box.max.x-box.min.x, height=box.max.y-box.min.y
    const scale=Math.max(width*1.3,height*1.15)
    const camera=new THREE.OrthographicCamera(-scale/2,scale/2,scale/2,-scale/2,1,2000)
    camera.position.set(center.x,center.y,1000);camera.lookAt(center.x,center.y,0);camera.updateProjectionMatrix()
    renderer.render(scene,camera)
    const pixels=new Uint8Array(500*500*4);renderer.getContext().readPixels(0,0,500,500,renderer.getContext().RGBA,renderer.getContext().UNSIGNED_BYTE,pixels)
    const rows=[]
    for(let y=0;y<500;y++){let left=500,right=-1;for(let x=0;x<500;x++){const p=(y*500+x)*4;if(pixels[p]<32){left=Math.min(left,x);right=x}}if(right>=left)rows.push({y,width:right-left+1})}
    const bottom=rows[0].y, top=rows.at(-1).y
    const widthAt=fraction=>rows.find(row=>row.y===Math.round(bottom+(top-bottom)*fraction))?.width ?? 0
    return {bottom,top,body:widthAt(.50),crown:widthAt(.96)}
  },positions)
}

test('isolated measured Mission profile renders a narrower crown',async ({page}) => {
  expect(tower.height).toBe(326)
  expect(tower.profile.at(-1)).toEqual([326,.635])
  const geometry = model.buildingMesh({rings:[ring],height:tower.height,profile:tower.profile},0)
  const positions = geometry.attributes.position
  const widthAt = height => {
    const values = []
    for (let i=0;i<positions.count;i++) if (Math.abs(positions.getY(i)-height)<.001) values.push(positions.getX(i))
    return Math.max(...values)-Math.min(...values)
  }
  const baseWidth = widthAt(0)
  expect(widthAt(268.5)/baseWidth).toBeCloseTo(.883,3)
  expect(widthAt(319.5)/baseWidth).toBeCloseTo(.635,3)
  expect(widthAt(326)/baseWidth).toBeCloseTo(.635,3)
  geometry.dispose()
  const {bottom,top,body,crown}=await silhouette(page,tower.profile)
  expect(top-bottom).toBeGreaterThan(300)
  expect(body).toBeGreaterThan(15)
  expect(crown).toBeGreaterThan(15)
  expect(crown).toBeLessThan(body*.88)
})
