import { expect, test } from '@playwright/test'
import { gzipSync } from 'node:zlib'
import { cityBuildings } from './app/neighborhood.mjs'
import { parcelBoundary } from './app/parcel-boundary.mjs'

test.use({channel:'chrome'})

const box = (west,south,east,north) => [[west,south],[east,south],[east,north],[west,north]]
const yard = box(-6,-8,6,8)
const home = box(-4,-5,4,5)
const horseshoe = [[-15,-15],[15,-15],[15,15],[10,15],[10,-12],[-10,-12],[-10,15],[-15,15]]
const outline = (rings, height = 9) => ({rings,height})

test('parcel footprints select actual overlapping profiles and legacy buildings',()=>{
  const profiles = [outline([horseshoe],42),outline([home]),outline([box(4,-1,16,1)],12)]
  const wrongId = {...outline([box(19,1,22,3)]),selected:true}
  const wrongGeometry = {...outline([box(-8,-2,-4,2)]),selected:false}
  const result = cityBuildings([wrongId,wrongGeometry],profiles,[[yard]])
  expect(result.map(item=>item.selected)).toEqual([false,true,false,true,true])
  expect(cityBuildings([],profiles.slice(0,1),[[yard]])[0].selected).toBe(false)
})

test('parcel footprints respect holes, rotation, edges and point contact',()=>{
  const testSelected = (parcel,building) => cityBuildings([],[outline(building)],parcel)[0].selected
  const courtyard = box(-9,-10,9,10)
  expect(testSelected([[yard]],[box(-16,-16,16,16),courtyard])).toBe(false)
  expect(testSelected([[box(-16,-16,16,16),courtyard]],[yard])).toBe(false)
  expect(testSelected([[yard]],[box(-16,-16,16,16),box(-5,-7,5,7)])).toBe(true)
  expect(testSelected([[yard]],[box(6,-3,9,3)])).toBe(false)
  expect(testSelected([[yard]],[box(6,8,9,11)])).toBe(false)
  expect(testSelected([[yard]],[yard.slice().reverse()])).toBe(true)
  const diamond = [[0,-5],[5,0],[0,5],[-5,0]]
  expect(testSelected([[box(3,3,5,5)]],[diamond])).toBe(false)
  expect(testSelected([[box(2,2,5,5)]],[diamond])).toBe(true)
  expect(testSelected([[box(6,8,9,11)],[yard]],[diamond])).toBe(true)
  const triangle = [[0,0],[4,0],[0,4]]
  expect(testSelected([[triangle]],[[[4,4],[4,0],[0,4]]])).toBe(false)
  expect(testSelected([[triangle]],[triangle.slice().reverse()])).toBe(true)
  expect(testSelected([[courtyard]],[box(-16,-16,16,16),courtyard])).toBe(false)
})

test('parcel footprints retain the identified legacy fallback without transferring it through empty space',()=>{
  const legacy = {...outline([horseshoe]),selected:true}
  const profiles = [outline([home],42)]
  expect(cityBuildings([legacy],profiles,[]).map(item=>item.selected)).toEqual([true,false])
  expect(cityBuildings([],profiles,[])[0].selected).toBe(false)
  expect(cityBuildings([],profiles,[[[]]])[0].selected).toBe(false)
  const options = [outline([box(-4,-4,4,4)],12),outline([home],21)]
  const known = {...outline([home]),selected:true}
  expect(cityBuildings([known],options,[]).map(item=>item.selected)).toEqual([false,false])
  const split = [outline([box(-4,-5,0,5)],12),outline([box(0.5,-5,4,5)],21)]
  expect(cityBuildings([known],split,[]).map(item=>item.selected)).toEqual([false,false])
})

test('parcel footprints preserve selected legacy coverage when the mapped replacement misses the lot',()=>{
  const cases = [
    [horseshoe,home,box(-14,-5,-11,5)],
    [box(-5,-5,5,5),box(-1,-1,1,1),box(-4,-4,-2,-2)],
  ]
  for (const [oldFootprint,newFootprint,boundary] of cases) {
    const legacy = {...outline([oldFootprint]), selected:true}
    const profiles = [outline([newFootprint],42)]
    expect(cityBuildings([legacy],profiles,[[boundary]]).map(item=>[item.height,item.selected])).toEqual([[9,true],[42,false]])
  }
})

test('parcel footprints preserve an identified building beside a mere overlap sliver',()=>{
  const legacy = {...outline([box(0,0,10,10)]),selected:true}
  const profile = outline([box(9.9,0,20,10)],42)
  expect(cityBuildings([legacy],[profile],[]).map(item=>item.selected)).toEqual([true,false])
  const islands = [[box(0,0,2,2)],[box(18,0,20,2)]]
  expect(cityBuildings([legacy],[profile],islands).map(item=>item.selected)).toEqual([true,true])
  const bridge = outline([box(4,0,20,10)],42)
  expect(cityBuildings([legacy],[bridge],islands).map(item=>item.selected)).toEqual([true,true])
})

test('parcel footprints reject missing or crossing boundaries before drawing',()=>{
  const polygon = (...rings) => ({type:'Polygon',coordinates:rings.map(ring=>[...ring,ring[0]])})
  const selfCrossing = [[0,0],[5,5],[0,4],[4,0]]
  const crossedHole = [[-2,-2],[-2,2],[8,2],[8,-2]]
  const shell = box(0,0,10,10)
  const vertexCrossing = [[8,5],[10,2],[12,5],[10,8]]
  const touching = [[10,5],[8,4],[8,6]]
  expect(parcelBoundary({type:'MultiPolygon',coordinates:[null]})).toBeNull()
  expect(parcelBoundary(polygon(selfCrossing))).toBeNull()
  expect(parcelBoundary(polygon(yard,crossedHole))).toBeNull()
  expect(parcelBoundary(polygon(shell,vertexCrossing))).toBeNull()
  expect(parcelBoundary(polygon(shell,touching))).not.toBeNull()
  expect(parcelBoundary(polygon(shell,[...touching.slice(1),touching[0]]))).not.toBeNull()
  const firstHole = box(2,2,6,6)
  const secondHole = box(6,6,8,8)
  expect(parcelBoundary(polygon(shell,firstHole,secondHole))).not.toBeNull()
  expect(parcelBoundary(polygon(shell,[...firstHole.slice(2),...firstHole.slice(0,2)],secondHole))).not.toBeNull()
  const valid = polygon(yard,home)
  expect(parcelBoundary(valid)).toBe(valid)
})

test('parcel footprints withhold a single height for multiple buildings and recover at 320px',async ({page})=>{
  await page.setViewportSize({width:320,height:800})
  const latitude = 37.7905, longitude = -122.3985
  const east = Math.cos(latitude*Math.PI/180)*111320
  const geo = vertices => vertices.map(([x,z])=>[longitude+x/east,latitude-z/111000])
  const boundary = geo([...yard,yard[0]])
  const key = '-12240_3778'
  const address = '100 Synthetic Survey Way', id = '990000001', parcel = '9999001'
  const url = 'http://localhost:3200/?'+new URLSearchParams({address,id,view:'3d'})
  let buildings = []
  let profiles = []
  let shape = {type:'Polygon',coordinates:[boundary]}
  await page.route('**/*',route=>{
    const {hostname,pathname} = new URL(route.request().url())
    if (hostname !== 'localhost') return route.abort()
    if (pathname === '/api/search') return route.fulfill({json:[{address,eas_baseid:id,parcel_number:parcel,latitude,longitude,exact:true}]})
    if (pathname === '/api/lot') return route.fulfill({json:{blklot:parcel,block_num:'9999',lot_num:'001',zoning_code:'RH-1',shape}})
    if (pathname === '/api/buildings') return route.fulfill({json:buildings})
    if (pathname === '/neighborhood-data/index.json') return route.fulfill({json:{terrain:[],buildings:[]}})
    if (pathname.endsWith('/profiles/index.json')) return route.fulfill({json:[key]})
    if (pathname.endsWith(`/profiles/${key}.json.gz`)) return profiles ?
      route.fulfill({contentType:'application/octet-stream',body:gzipSync(JSON.stringify(profiles))}) : route.fulfill({status:503})
    if (pathname.startsWith('/neighborhood-data/')) return route.abort()
    return route.continue()
  })
  const mapped = (id,vertices,height) => ({id,ring:geo(vertices),height})
  const refresh = async (records,count) => {
    profiles = records
    await page.reload()
    await expect(page.getByText(`Approximate lot boundary · ${parcel}`)).toBeVisible()
    await expect(page.getByText(`${count} buildings`,{exact:true})).toBeVisible()
  }
  const neighbor = mapped('synthetic-neighbor',horseshoe,42)
  const house = mapped('synthetic-home',home,9)
  profiles = [house,neighbor]
  await page.goto(url)
  await expect(page.getByText('Approximate lot boundary · '+parcel)).toBeVisible()
  await expect(page.getByText('2 buildings',{exact:true})).toBeVisible()
  await expect(page.getByText(/Selected height ≈ 9 m/)).toBeVisible()
  await refresh([neighbor],1)
  await expect(page.getByText(/Selected height/)).toHaveCount(0)
  await refresh([house,neighbor,mapped('synthetic-shed',box(4.2,0,5.5,3),12)],3)
  await expect(page.getByText(/Multiple building footprints match this parcel/)).toBeVisible()
  await expect(page.getByText(/Selected height/)).toHaveCount(0)
  const legacyHome = {mblr:'SF'+parcel,hgt_median_m:9,shape:{type:'Polygon',coordinates:[geo([...home,home[0]])]}}
  buildings = [legacyHome]
  await refresh(null,1)
  await expect(page.getByText(/Selected height ≈ 9 m/)).toBeVisible()
  shape = {type:'MultiPolygon',coordinates:[null]}
  buildings = []
  profiles = [neighbor]
  await page.reload()
  await expect(page.getByText('Address point only · Lot boundary unavailable')).toBeVisible()
  await expect(page.getByText('1 buildings',{exact:true})).toBeVisible()
  await expect(page.getByText(/Selected height/)).toHaveCount(0)
  shape = {type:'Polygon',coordinates:[boundary]}
  await refresh([house,neighbor],2)
  await expect(page.getByText(/Selected height ≈ 9 m/)).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
})
