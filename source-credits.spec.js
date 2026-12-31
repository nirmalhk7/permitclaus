import { expect, test } from '@playwright/test'
import { gzipSync } from 'node:zlib'

test.use({channel:'chrome',viewport:{width:320,height:800}})

const place = {address:'100 Synthetic Survey Way',eas_baseid:'990000001',parcel_number:'9999001',
  latitude:37.7905,longitude:-122.3985,exact:true}
const url = view => 'http://localhost:3200/?'+new URLSearchParams({address:place.address,id:place.eas_baseid,view})
const ring = (west,east) => [[west,37.79045],[east,37.79045],[east,37.79055],[west,37.79055]]
const shape = points => ({type:'Polygon',coordinates:[[...points,points[0]]]})
const house = ring(-122.39855,-122.39845)
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==','base64')

test.beforeEach(async ({page})=>{
  await page.route('**/*',route=>{
    const target = new URL(route.request().url())
    if (target.hostname !== 'localhost') return route.abort()
    if (target.pathname === '/api/search') return route.fulfill({json:[place]})
    if (target.pathname === '/api/lot') return route.fulfill({json:{blklot:place.parcel_number,shape:shape(house)}})
    return route.continue()
  })
})

test('shows the active imagery credit through switches and tile failure',async ({page})=>{
  let aerial = 'healthy'
  let release
  const delayed = new Promise(resolve=>{release = resolve})
  const imagery = route=>route.fulfill({contentType:'image/png',body:png})
  await page.route('https://basemap.nationalmap.gov/**',async route=>{
    if (aerial === 'healthy') return imagery(route)
    await delayed
    return route.abort().catch(()=>{})
  })
  await page.route('https://tile.openstreetmap.org/**',imagery)
  await page.goto(url('aerial'))
  const map = page.getByRole('region',{name:'Parcel map'})
  const credit = map.locator('.leaflet-control-attribution')
  await expect(credit).toContainText('USGS')
  await page.getByRole('button',{name:'Streets',exact:true}).click()
  await expect(credit).toContainText('OpenStreetMap')
  await expect(credit).not.toContainText('USGS')
  aerial = 'delayed'
  await page.getByRole('button',{name:'Aerial',exact:true}).click()
  await expect(credit).toContainText('USGS')
  await expect(credit).not.toContainText('OpenStreetMap')
  await page.getByRole('button',{name:'Streets',exact:true}).click()
  release()
  await expect(credit).toContainText('OpenStreetMap')
  await expect(credit).not.toContainText('USGS')
  await expect(page.getByText(/Some map tiles failed/)).toHaveCount(0)
})

test('credits only building sources that contribute to the 3D scene',async ({page})=>{
  const lidar = {id:'synthetic-lidar',ring:house,height:12,lidar:true}
  const legacy = points=>({mblr:'SF'+place.parcel_number,hgt_median_m:9,shape:shape(points)})
  let buildings = null
  let profiles = [lidar]
  let features = []
  await page.route('**/api/buildings?**',route=>buildings ? route.fulfill({json:buildings}) : route.fulfill({status:503}))
  await page.route('**/neighborhood-data/index.json',route=>route.fulfill({json:{terrain:[],buildings:['-6120_1889']}}))
  await page.route('**/neighborhood-data/osm-*.json',route=>route.fulfill({json:features}))
  await page.route('**/neighborhood-data/profiles/index.json',route=>route.fulfill({json:['-12240_3778']}))
  await page.route('**/neighborhood-data/profiles/*.json.gz',route=>route.fulfill({body:gzipSync(JSON.stringify(profiles))}))
  const dataSF = page.getByRole('link',{name:'DataSF 2010 model'})
  const lidarCredit = page.getByRole('link',{name:/LiDAR/})
  await page.goto(url('3d'))
  await expect(page.getByText(/Selected height ≈ 12 m/)).toBeVisible()
  await expect(lidarCredit).toBeVisible()
  await expect(dataSF).toHaveCount(0)
  features = [{id:1,ring:house,roof:{shape:'hipped',height:2}}]
  await page.reload()
  await expect(page.getByText(/Selected height ≈ 12 m/)).toBeVisible()
  await expect(lidarCredit).toBeVisible()
  await expect(dataSF).toHaveCount(0)
  features = []
  buildings = [legacy(house)]
  await page.reload()
  await expect(lidarCredit).toBeVisible()
  await expect(dataSF).toHaveCount(0)
  buildings.push(legacy(ring(-122.3988,-122.3987)))
  await page.reload()
  await expect(lidarCredit).toBeVisible()
  await expect(dataSF).toBeVisible()
  profiles = []
  await page.reload()
  await expect(dataSF).toBeVisible()
  await expect(lidarCredit).toHaveCount(0)
  buildings = [legacy(house)]
  features = [{id:1,ring:house,height:14,roof:{shape:'hipped',height:2}}]
  await page.reload()
  await expect(page.getByText(/Selected height ≈ 14 m/)).toBeVisible()
  await expect(dataSF).toHaveCount(0)
  features = [{id:1,ring:house,roof:{shape:'hipped',height:2}}]
  await page.reload()
  await expect(page.getByText(/Selected height ≈ 9 m/)).toBeVisible()
  await expect(dataSF).toBeVisible()
  buildings = null
  await page.reload()
  await expect(page.getByRole('status').filter({hasText:'Building data unavailable'})).toBeVisible()
  await expect(dataSF).toHaveCount(0)
  await expect(lidarCredit).toHaveCount(0)
})
