import { expect, test } from '@playwright/test'
import * as model from './app/neighborhood.mjs'
import { readFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'

test.use({channel:'chrome'})

const ring = [[0,0],[10,0],[10,6],[0,6]]
const cityHeight = 7

test('terrain interpolates a slope and falls back when a grid has a hole', () => {
  const heights = new Map([['0,0',10],['1,0',20],['0,1',30],['1,1',40]])
  const heightAt = (x,y) => heights.get(x+','+y)
  expect(model.sampleGrid(heightAt, 0.25, 0.75)).toBe(27.5)
  heights.delete('1,1')
  expect(model.sampleGrid(heightAt, 0.25, 0.75)).toBeNull()
  expect(model.sampleGrid(() => undefined, 0, 0)).toBeNull()
})

for (const shape of ['gabled', 'hipped']) {
  test(`${shape} roof has eaves and a ridge within the mapped height`, () => {
    const geometry = model.buildingMesh({rings:[ring], height:10, roof:{shape, height:3}}, 20)
    const positions = geometry.getAttribute('position')
    const ridge = []
    for (let i = 0; i < positions.count; i++) {
      if (positions.getY(i) === 30) ridge.push([positions.getX(i),positions.getZ(i)])
    }
    geometry.computeBoundingBox()
    expect(geometry.boundingBox.min.y).toBe(20)
    expect(geometry.boundingBox.max.y).toBe(30)
    expect(ridge.every(([x,z]) => z === 3 && (shape === 'gabled' || (x > 0 && x < 10)))).toBe(true)
    expect(new Set(ridge.map(([x])=>x)).size).toBe(2)
    expect(Array.from({length:positions.count}, (_,i)=>positions.getY(i))).toContain(27)
    geometry.dispose()
  })
}

test('missing or ambiguous OSM data keeps the original block', () => {
  const feature = {id:1, ring, height:10, roof:{shape:'gabled',height:3}}
  for (const options of [[], [feature,{...feature,id:2}], [{...feature,ring:[[8,0],[18,0],[18,6],[8,6]]}]]) {
    expect(model.buildingSections([[ring]],cityHeight,options)).toEqual([{rings:[ring],height:cityHeight}])
  }
  const [section] = model.buildingSections([[ring]],cityHeight,[feature])
  expect(section).toMatchObject({height:10,roof:{shape:'gabled',height:3}})
})

test('complete building parts replace the parent extrusion without duplicate volume', () => {
  const part = (id, start, end, height) => ({id, ring:[[start,0],[end,0],[end,6],[start,6]], height, part:true})
  const low = part(1,0,5,4)
  const high = part(2,5,10,9)
  expect(model.buildingSections([[ring]],cityHeight,[low,high]).map(({height})=>height)).toEqual([4,9])
  expect(model.buildingSections([[ring]],cityHeight,[low])).toEqual([{rings:[ring],height:cityHeight}])
})

test('spatial pruning preserves building part order across cell edges', () => {
  const footprint = [[24,-5],[40,-5],[40,5],[24,5]]
  const part = (start,end,height) => ({ring:[[start,-5],[end,-5],[end,5],[start,5]],height,part:true})
  const features = [part(32,40,9),part(24,32,4),...Array.from({length:40},(_,i)=>part(200+i*20,210+i*20,5))]
  const candidates = model.indexBuildingFeatures(features)(model.ringBounds(footprint))
  expect(candidates.length).toBeLessThan(features.length)
  expect(model.buildingSections([[footprint]],7,candidates)).toEqual(model.buildingSections([[footprint]],7,features))
  expect(model.buildingSections([[footprint]],7,candidates).map(({height})=>height)).toEqual([9,4])
})

test('an elevated building part starts above the ground', () => {
  const geometry = model.buildingMesh({rings:[ring],height:8,minHeight:3}, 20)
  geometry.computeBoundingBox()
  expect(geometry.boundingBox.min.y).toBe(23)
  expect(geometry.boundingBox.max.y).toBe(28)
  geometry.dispose()
})

test('draped parcel vertices follow terrain inside the footprint', () => {
  const geometry = model.parcelSurface([[ring]], (x,z) => x === 0 || x === 10 ? 0 : z + 2)
  const positions = geometry.getAttribute('position')
  expect(Array.from({length:positions.count}, (_,i)=>positions.getY(i)).some(height=>height>2)).toBe(true)
  geometry.dispose()
})

test.describe('ordinary blocks in the 3D parcel view', () => {
  for (const {address,id,lot,width} of [
    {address:'1500 Castro St',id:460785,width:1280},
    {address:'1400 35th Ave',id:319072,lot:'1819039A',width:320}
  ]) {
    test(`renders sourced terrain and restores ${address} at ${width}px`, async ({page}) => {
      await page.setViewportSize({width,height:800})
      const params = new URLSearchParams({address,id,view:'3d'})
      const url = 'http://localhost:3200/?'+params
      await page.goto(url)
      const canvas = page.getByLabel('3D neighborhood')
      await expect(page.getByRole('link',{name:'USGS terrain'})).toBeVisible({timeout:20000})
      const label = lot ? 'Approximate lot boundary · '+lot : 'Address point only · Lot boundary unavailable'
      await expect(page.getByText(label)).toBeVisible({timeout:20000})
      await canvas.focus()
      const before = await canvas.screenshot()
      await page.keyboard.press('ArrowRight')
      expect(await canvas.screenshot()).not.toEqual(before)
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
      await page.reload()
      await expect(page.getByRole('link',{name:'USGS terrain'})).toBeVisible({timeout:20000})
      await expect(page.getByRole('button',{name:'3D'})).toHaveAttribute('aria-pressed','true')
      await expect(page).toHaveURL(url)
    })
  }

  test('a mapped roof and the parcel surface render together while orbiting', async ({page}) => {
    await page.goto('http://localhost:3200/?address=415+Dewey+Blvd&id=348295&view=3d')
    await expect(page.getByRole('link',{name:'© OpenStreetMap contributors'})).toBeVisible({timeout:20000})
    await expect(page.getByText('Approximate lot boundary · 2879029')).toBeVisible({timeout:20000})
    const canvas = page.getByLabel('3D neighborhood')
    await canvas.focus()
    for (const key of ['ArrowRight','ArrowLeft']) {
      await page.keyboard.press(key)
      const png = await canvas.screenshot()
      const lotPixels = await page.evaluate(async screenshot=>{
        const bytes = Uint8Array.from(atob(screenshot),character=>character.charCodeAt(0))
        const painted = await createImageBitmap(new Blob([bytes],{type:'image/png'}))
        const bitmap = new OffscreenCanvas(painted.width,painted.height)
        const context = bitmap.getContext('2d')
        context.drawImage(painted,0,0)
        const {data} = context.getImageData(0,0,painted.width,painted.height)
        let count = 0
        for (let i=0; i<data.length; i+=4) {
          if (data[i] === 113 && data[i+1] === 188 && data[i+2] === 255) count++
        }
        return count
      },png.toString('base64'))
      expect(lotPixels).toBeGreaterThan(30)
    }
  })

  test('ordinary blocks still render when the additional datasets are unavailable', async ({page}) => {
    await page.route('**/neighborhood-data/**',route=>route.abort())
    await page.goto('http://localhost:3200/?address=1500+Castro+St&id=460785&view=3d')
    await expect(page.getByText(/\d+ buildings/)).toBeVisible({timeout:20000})
    await expect(page.getByText('Approximate heights · Flat ground', {exact:false})).toBeVisible()
    await expect(page.getByRole('link',{name:'USGS terrain'})).toHaveCount(0)
  })
})

test('renders the bundled 3D profiles when the legacy buildings request cannot connect', async ({page}) => {
  await page.route('**/api/buildings?**', route => route.abort())
  await page.route('**/api/lot?**', route => route.fulfill({json:{}}))
  await page.goto('http://localhost:3200/?address=415+Mission+St&id=485980&view=3d')
  await expect(page.getByText(/\d+ buildings/)).toBeVisible({timeout:15000})
  await expect(page.getByRole('link',{name:/LiDAR/})).toBeVisible()
})

test('Transamerica Pyramid replaces only its own footprint and tapers to a 260 m tip', () => {
  const footprint = [[-122.4031,37.7954],[-122.4025,37.7955],[-122.4024,37.795],[-122.403,37.7949]]
  expect(model.isPyramid('SF0207032',footprint)).toBe(true)
  expect(model.isPyramid('SF0207032',ring)).toBe(false)
  expect(model.isPyramid('SF0207031',footprint)).toBe(false)
  const geometry = model.pyramidGeometry()
  geometry.computeBoundingBox()
  expect(geometry.boundingBox.max.y).toBeCloseTo(259.9944,3)
  const points = geometry.getAttribute('position')
  const levels = Array.from({length:points.count},(_,i)=>points.getY(i))
  expect(levels.some(y=>Math.abs(geometry.boundingBox.max.y-y-64.6176)<0.001)).toBe(true)
  const widths = [0,0,0]
  for (let i=0;i<points.count;i++) {
    const y = points.getY(i)
    const band = y < 25 ? 0 : y >= 195 ? 2 : 1
    widths[band] = Math.max(widths[band], Math.abs(points.getX(i)))
  }
  expect(widths[0]).toBeGreaterThan(21)
  expect(widths[1]).toBeLessThan(widths[0])
  expect(widths[2]).toBeLessThan(7)
  geometry.dispose()
})

test('ordinary building walls have repeating facade coordinates and plain roofs', () => {
  const geometry = model.buildingMesh({rings:[ring],height:15},0)
  const uv = geometry.getAttribute('uv')
  expect(uv).toBeDefined()
  const normals = geometry.getAttribute('normal')
  const wall = []
  for (let i=0;i<uv.count;i++) {
    if (normals.getY(i)>0.9) expect(uv.getY(i)).toBe(0)
    if (Math.abs(normals.getY(i))<0.1) wall.push(uv.getY(i))
  }
  expect(Math.max(...wall)).toBeGreaterThan(3)
  geometry.dispose()
})

test('600 Montgomery opens the sourced 853 ft Pyramid on parcel 0207032', async ({page})=>{
  await page.setViewportSize({width:583,height:854})
  await page.goto('http://localhost:3200/?address=600+Montgomery+St&id=279845&view=3d')
  await expect(page.getByText(/Approximate lot boundary · 0207032/)).toBeVisible({timeout:20000})
  await expect(page.getByRole('link',{name:'Transamerica Pyramid · 853 ft'})).toBeVisible()
})

test('city profiles replace old blocks, add newer buildings and preserve parcel selection',()=>{
  const legacy = [{rings:[ring],height:7,selected:true}]
  const profiles = [
    {rings:[ring],height:18,levels:5},
    {rings:[ring.map(([x,y])=>[x+20,y])],height:25}
  ]
  const result = model.cityBuildings(legacy,profiles,[])
  expect(result.map(item=>item.height)).toEqual([18,25])
  expect(result[0].selected).toBe(true)
  expect(result[1].selected).toBe(false)
  expect(model.cityBuildings(legacy,[],[])).toEqual(legacy)
})

test('measured tower sections narrow toward the crown and retain published height',()=>{
  const geometry = model.buildingMesh({rings:[ring],height:326,profile:[[0,1],[270,0.85],[326,0.62]]},5)
  const positions = geometry.attributes.position
  const top = []
  for(let i=0;i<positions.count;i++) {
    if(positions.getY(i)===331) top.push(positions.getX(i))
  }
  expect(Math.max(...top)-Math.min(...top)).toBeCloseTo(6.2)
  geometry.dispose()
})

test('415 Mission shows the newer mapped tower at its full height',async ({page})=>{
  await page.goto('http://localhost:3200/?address=415+Mission+St&id=485980&view=3d')
  await expect(page.getByText(/326 m/)).toBeVisible({timeout:15000})
  await expect(page.getByRole('link',{name:/LiDAR/})).toBeVisible()
})

test('Mission tower profile renders, rotates, and excludes distant landmarks', async ({page})=>{
  await page.setViewportSize({width:1120,height:850})
  const profileFile = readFileSync('public/neighborhood-data/profiles/-12240_3778.json.gz')
  const records = JSON.parse(gunzipSync(profileFile))
  const tower = records.find(record=>record.id==='w431972186-0')
  expect(tower.height).toBe(326)
  const boundary = [...tower.ring,tower.ring[0]]
  let includeTower = true
  let profileRequests = 0
  await page.route('**/*',route=>{
    const url = new URL(route.request().url())
    return ['localhost','127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort()
  })
  await page.route('**/api/lot?**',route=>route.fulfill({json:{blklot:'3720009',block_num:'3720',lot_num:'009',zoning_code:'C-3',shape:{type:'Polygon',coordinates:[boundary]}}}))
  await page.route('**/api/buildings?**',route=>route.fulfill({json:[]}))
  await page.route('**/neighborhood-data/profiles/-12240_3778.json.gz',route=>{
    profileRequests++
    return route.fulfill({contentType:'application/octet-stream',body:includeTower ? profileFile : gzipSync(JSON.stringify(records.filter(row=>row.id!==tower.id)))})
  })
  await page.route(/https:\/\/(basemap\.nationalmap\.gov|tile\.openstreetmap\.org)\//,route=>route.abort())
  await page.goto('http://localhost:3200/?address=415+Mission+St&id=485980&view=3d')
  await expect(page.getByText(/326 m/)).toBeVisible({timeout:15000})
  expect(profileRequests).toBe(1)
  await expect(page.getByRole('link',{name:/LiDAR/})).toBeVisible()
  await expect(page.getByRole('link',{name:/Transamerica Pyramid/})).toHaveCount(0)
  const canvas = page.getByLabel('3D neighborhood')
  const original = await canvas.screenshot()
  await canvas.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(async()=>Buffer.compare(await canvas.screenshot(),original)).not.toBe(0)
  includeTower = false
  await page.reload()
  await expect.poll(()=>profileRequests).toBe(2)
  await expect(page.getByText(/326 m/)).toHaveCount(0)
  await expect(canvas).toBeVisible()
  expect(Buffer.compare(await canvas.screenshot(),original)).not.toBe(0)
})

test('all bundled city profiles have usable heights and ordered roof sections', async ()=>{
  const {readFileSync} = await import('node:fs')
  const {gunzipSync} = await import('node:zlib')
  const directory = 'public/neighborhood-data/profiles/'
  const cells = JSON.parse(readFileSync(directory+'index.json'))
  const ids = new Set()
  for(const cell of cells) {
    const records = JSON.parse(gunzipSync(readFileSync(directory+cell+'.json.gz')))
    for(const record of records) {
      const heights = [0,...(record.tiers ?? []).map(([height])=>height),record.height]
      if (ids.has(record.id) || record.ring.length<3 || heights.some((h,i)=>i>0 && !(h>heights[i-1]))) {
        throw new Error('Invalid profile '+record.id+' in '+cell)
      }
      ids.add(record.id)
    }
  }
  expect(ids.size).toBeGreaterThan(150000)
})

test('building outlines match Three.js across seams, roofs and degenerate faces', async () => {
  const {EdgesGeometry, BufferGeometry, Float32BufferAttribute, BoxGeometry} = await import('three')
  const {mergeGeometries} = await import('three/addons/utils/BufferGeometryUtils.js')
  const block = model.buildingMesh({rings:[ring],height:8}, -3)
  const roof = model.buildingMesh({rings:[ring],height:10,roof:{shape:'hipped',height:2}}, -3)
  const faces = new BufferGeometry()
  faces.setAttribute('position',new Float32BufferAttribute([
    0,0,0, 1,0,0, 0,1,0,
    1,0,0, 0.00004,0,0, 0,-1,0,
    0,0,0, 1,0,0, 0,0,1,
    2,0,0, 2,0,0, 3,1,0
  ],3))
  for (const geometry of [block,roof,mergeGeometries([block,block.clone().translate(10,0,0),roof]),faces,new BoxGeometry()]) {
    const expected = new EdgesGeometry(geometry,25)
    expect(model.buildingEdges(geometry).attributes.position.array).toEqual(expected.attributes.position.array)
  }
})

test('overlapping parts count each coverage sample once at the 85% threshold', () => {
  const part = (width,depth) => ({part:true,height:9,ring:[[0,0],[width,0],[width,depth],[0,depth]]})
  const lower = part(10,4.8)
  const sections = upper => model.buildingSections([[ring]],cityHeight,[lower,upper])
  expect(sections(part(4,5.4))).toEqual([{rings:[ring],height:cityHeight}])
  expect(sections(part(5,5.4)).map(row=>row.height)).toEqual([9,9])
})
