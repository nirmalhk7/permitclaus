const { test, expect } = require('@playwright/test')

test.use({ channel: 'chrome' })
test('search resolves a full SF address and shows the lot over imagery and streets', async ({ page }) => {
  await page.goto('http://localhost:3200')
  await expect(page).toHaveTitle(/Permit Claus/)
  await expect(page.getByRole('heading', {name:'Permit Claus',exact:true})).toBeVisible()
  const field = page.getByRole('combobox')
  await field.fill('400 Van Ness Avenue, San Francisco, CA 94102')
  await field.press('Enter')
  await expect(page.getByRole('heading', {name:/400 Van Ness Ave/i})).toBeVisible({timeout:15000})
  await expect(page.getByRole('link',{name:'Permit Claus'})).toHaveAttribute('href','/')
  const map = page.getByRole('region', {name:'Parcel map'})
  await expect(page.getByText(/Approximate lot boundary · 0787001/)).toBeVisible({timeout:15000})
  const outline = map.locator('.leaflet-overlay-pane path[fill-rule=evenodd]:not([fill=none])')
  await expect(outline).toBeVisible()
  await expect(map.locator('img.leaflet-tile-loaded').first()).toBeVisible()
  await page.getByRole('button', {name:'Streets'}).click()
  await expect(outline).toBeVisible()
  await expect(map.getByText(/OpenStreetMap/)).toBeVisible()
})

test('mobile suggestions support keyboard selection and recovery after no matches', async ({page}) => {
  await page.setViewportSize({width:375,height:800})
  await page.goto('http://localhost:3200')
  const field = page.getByRole('combobox')
  await field.fill('00000000 nonexistent')
  await field.press('Enter')
  await expect(page.getByRole('status')).toContainText(/no match/i,{timeout:15000})
  await field.fill('400 van')
  await expect(page.getByRole('option').first()).toContainText(/400 Van Ness/i,{timeout:15000})
  await field.press('ArrowDown')
  await field.press('Enter')
  await expect(page.getByRole('region',{name:'Parcel map'})).toBeVisible({timeout:15000})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(375)
})

for (const [input, parcel] of [["123 O'Farrell Street #7", '0327021'], ['100 2nd Avenue', '1361038']]) {
  test('matches '+input, async ({request})=>{
    const result = await request.get('http://localhost:3200/api/search',{params:{q:input}})
    expect(await result.json()).toContainEqual(expect.objectContaining({exact:true,parcel_number:parcel}))
  })
}

test('shows an address point if no parcel ID exists',async ({page})=>{
  await page.goto('http://localhost:3200')
  await page.getByRole('combobox').fill('41 Tacoma St')
  await page.getByRole('button',{name:'Search'}).click()
  await expect(page.getByText(/Address point only/)).toBeVisible({timeout:15000})
  await expect(page.locator('.leaflet-overlay-pane path')).toBeVisible()
})

test('public imagery and interactive 3D surroundings share the selected lot', async ({page}) => {
  await page.goto('http://localhost:3200')
  await page.getByRole('combobox').fill('400 Van Ness Ave')
  await page.keyboard.press('Enter')
  const map = page.getByRole('region',{name:'Parcel map'})
  await expect(map.getByText(/USGS/)).toBeVisible()
  await expect(map.locator('img[src*="basemap.nationalmap.gov"].leaflet-tile-loaded').first()).toBeVisible({timeout:15000})
  await page.getByRole('button',{name:'3D'}).click()
  const scene = page.getByLabel('3D neighborhood')
  await expect(scene).toBeVisible({timeout:20000})
  await expect(page.getByText(/\d+ buildings/)).toBeVisible()
  await scene.focus()
  const before = await scene.screenshot()
  await page.keyboard.press('ArrowRight')
  expect(await scene.screenshot()).not.toEqual(before)
  await page.getByRole('button',{name:'Aerial'}).click()
  await expect(map).toBeVisible()
  await expect(page.getByText(/Approximate lot boundary · 0787001/)).toBeVisible()
})

test('outside locations cannot resolve to an SF street with the same name', async ({request}) => {
  for (const q of [
    '400 Van Ness Ave, Oakland, CA',
    '400 Van Ness Ave, South San Francisco, CA 94080',
    '400 Van Ness Ave #2 Oakland CA',
    '400 Van Ness Ave, San Francisco, NY',
    '400 Van Ness Ave CA 94612',
    '400 Van Ness Ave, SF, CA 94102, Canada',
    '400 Van Ness Ave, San Francisco, CA 94080'
  ]) {
    const response = await request.get('http://localhost:3200/api/search', {params:{q}})
    expect(response.ok()).toBe(true)
    expect.soft(await response.json(),q).toEqual([])
  }
})

test('rejects outside suggestions and submissions then accepts a corrected SF address', async ({page}) => {
  await page.goto('http://localhost:3200')
  const field = page.getByRole('combobox')
  await field.fill('400 Van Ness Ave, Oakland')
  await expect(page.getByRole('status')).toContainText(/San Francisco/)
  await expect(page.getByRole('option')).toHaveCount(0)
  await field.press('Enter')
  await expect(page.getByRole('status')).toContainText(/San Francisco/)
  await expect(page.getByRole('heading',{name:/Van Ness/})).toHaveCount(0)
  await field.fill('400 Van Ness Ave, Apt 2B, S.F., California 94102-1234, USA')
  await field.press('Enter')
  await expect(page.getByRole('heading',{name:'400 Van Ness Ave'})).toBeVisible()
})

test('address and map view URLs restore on refresh and history navigation', async ({page}) => {
  await page.goto('http://localhost:3200')
  const field = page.getByRole('combobox')
  const view = name => page.getByRole('button', {name, pressed:true})
  await field.fill('400 Van Ness Avenue, SF')
  await field.press('Enter')
  await expect(view('Aerial')).toBeVisible()
  const url = new URL(page.url())
  expect(url.searchParams.get('address')).toBe('400 Van Ness Ave')
  expect(url.searchParams.get('view')).toBe('aerial')
  await page.getByRole('button',{name:'Streets'}).click()
  await expect(page).toHaveURL(/view=streets/)
  await page.getByRole('button',{name:'3D'}).click()
  await expect(page).toHaveURL(/view=3d/)
  await page.reload()
  await expect(view('3D')).toBeVisible()
  await expect(field).toHaveValue('400 Van Ness Ave')
  await page.getByRole('button',{name:'Aerial'}).click()
  await expect(page).toHaveURL(url.href)
  await field.fill("123 O'Farrell")
  await page.getByRole('option').first().click()
  await expect(page).toHaveURL(/address=123\+O%27Farrell\+St/)
  await page.goBack()
  await expect(field).toHaveValue('400 Van Ness Ave')
  await expect(view('Aerial')).toBeVisible()
  const map = await page.getByRole('region',{name:'Parcel map'}).elementHandle()
  await page.goBack()
  await expect(view('3D')).toBeVisible()
  await page.goBack()
  await expect(view('Streets')).toBeVisible()
  expect(await map.evaluate(element => element.isConnected)).toBe(true)
  await page.goForward()
  await expect(view('3D')).toBeVisible()
})

test('a link restores the selected duplicate address and rejects outside addresses', async ({page}) => {
  await page.goto('http://localhost:3200/?address=100+Montgomery+St&id=453519&view=streets')
  await expect(page.getByRole('button',{name:'Streets',pressed:true})).toBeVisible()
  await page.getByRole('button',{name:'Aerial'}).click()
  expect(new URL(page.url()).searchParams.get('id')).toBe('453519')
  await page.goto('http://localhost:3200/?address=400+Van+Ness+Ave%2C+Oakland&view=3d')
  await expect(page.getByRole('status')).toContainText(/San Francisco/)
  await expect(page.getByLabel('3D neighborhood')).toHaveCount(0)
})
