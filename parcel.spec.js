const { test, expect } = require('@playwright/test')

test.use({ channel: 'chrome' })

test('clears a tile warning after the displayed tiles recover', async ({page}) => {
  let healthy = false
  const tile = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==', 'base64')
  await page.route('**/api/search?**', route => route.fulfill({json:[{address:'400 Van Ness Ave',eas_baseid:'454341',exact:true,parcel_number:'0787001',latitude:'37.7793',longitude:'-122.4192'}]}))
  await page.route('**/api/lot?**', route => route.fulfill({json:{}}))
  await page.route('https://tile.openstreetmap.org/**', route => healthy ? route.fulfill({contentType:'image/png',body:tile}) : route.abort())
  await page.goto('http://localhost:3200/?address=400+Van+Ness+Ave&id=454341&view=streets')
  const warning = page.getByText('Some map tiles failed to load. Try the other view.',{exact:true})
  await expect(warning).toBeVisible()
  healthy = true
  await page.getByRole('region',{name:'Parcel map'}).getByRole('button',{name:'Zoom out'}).click()
  await expect(warning).toBeHidden()
})
test('the browser can load the Permit Claus favicon', async ({page}) => {
  await page.goto('http://localhost:3200')
  const icon = page.locator('link[rel~="icon"]').first()
  await expect(icon).toBeAttached()
  const size = await icon.evaluate(async link => {
    const image = new Image()
    image.src = link.href
    await image.decode()
    return [image.naturalWidth,image.naturalHeight]
  })
  expect(size[0]).toBeGreaterThanOrEqual(16)
  expect(size[0]).toBe(size[1])
})

test('search resolves a full SF address and shows the lot over imagery and streets', async ({ page }) => {
  await page.goto('http://localhost:3200')
  await expect(page).toHaveTitle(/Permit Claus/)
  await expect(page.getByRole('heading', {name:'Permit Claus',exact:true})).toBeVisible()
  const field = page.getByRole('combobox',{name:'San Francisco address'})
  await field.fill('400 Van Ness Avenue, San Francisco, CA 94102')
  await field.press('Enter')
  await expect(page.getByRole('heading', {name:/400 Van Ness Ave/i})).toBeVisible({timeout:15000})
  await expect(page.getByRole('link',{name:'Permit Claus'})).toHaveAttribute('href','/')
  const map = page.getByRole('region', {name:'Parcel map'})
  await expect(page.getByText(/Approximate lot boundary · 0787001/)).toBeVisible({timeout:15000})
  const outline = map.locator('.leaflet-overlay-pane path[fill-rule=evenodd]:not([fill=none])')
  await expect(outline).toBeVisible()
  await expect(map.locator('img.leaflet-tile-loaded').first()).toBeVisible({timeout:15000})
  await page.getByRole('button', {name:'Streets'}).click()
  await expect(outline).toBeVisible()
  await expect(map.getByText(/OpenStreetMap/)).toBeVisible()
})

test('mobile suggestions support keyboard selection and recovery after no matches', async ({page}) => {
  await page.setViewportSize({width:375,height:800})
  await page.goto('http://localhost:3200')
  const field = page.getByRole('combobox',{name:'San Francisco address'})
  await field.fill('00000000 nonexistent')
  await field.press('Enter')
  await expect(page.getByRole('status')).toContainText(/no match/i,{timeout:15000})
  await field.fill('400 van')
  await expect(page.getByRole('listbox',{name:'Address matches',includeHidden:true}).getByRole('option').first()).toContainText(/400 Van Ness/i,{timeout:15000})
  await field.press('ArrowDown')
  await field.press('Enter')
  await expect(page.getByRole('region',{name:'Parcel map'})).toBeVisible({timeout:15000})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(375)
})

for (const [input, parcel] of [["123 O'Farrell Street #7", '0327021'], ['100 2nd Avenue', '1361038'],
  ['400 Van Ness Ave # 12345', '0787001'], ['400 Van Ness Ave Apt # 12345-6789', '0787001'],
  ['400 Van Ness Ave Apt 12345', '0787001'], ['400 Van Ness Ave Apt 12345-6789', '0787001'],
  ['400 Van Ness Ave Apt 12345, San Francisco, CA 94102-6789', '0787001'],
  ['449 Buena Vista Avenue East, San Francisco, CA 94117', '2607063']]) {
  test('matches '+input, async ({request})=>{
    const result = await request.get('http://localhost:3200/api/search',{params:{q:input}})
    expect(await result.json()).toContainEqual(expect.objectContaining({exact:true,parcel_number:parcel}))
  })
}

test('suggests the full street name when a postdirection is abbreviated', async ({request}) => {
  const result = await request.get('http://localhost:3200/api/search',{params:{q:'449 Buena Vista Avenue E'}})
  expect(await result.json()).toContainEqual(expect.objectContaining({address:'449 Buena Vista Ave East',parcel_number:'2607063'}))
})

test('keeps the requested map view after resolving an ambiguous shared address', async ({page}) => {
  await page.route('**/api/lot?**', route => route.fulfill({json:{}}))
  await page.route(/https:\/\/(basemap\.nationalmap\.gov|tile\.openstreetmap\.org)\//, route => route.abort())
  await page.goto('http://localhost:3200/?address=100+Montgomery+St&view=streets')
  await page.getByRole('option',{name:/94104/}).click()
  await expect(page.getByRole('button',{name:'Streets'})).toHaveAttribute('aria-pressed','true')
  expect(new URL(page.url()).searchParams.get('id')).toBe('453519')
  expect(new URL(page.url()).searchParams.get('view')).toBe('streets')
})

test('shows an address point if no parcel ID exists',async ({page})=>{
  await page.goto('http://localhost:3200')
  await page.getByRole('combobox',{name:'San Francisco address'}).fill('41 Tacoma St')
  await page.getByRole('button',{name:'Search'}).click()
  await expect(page.getByText(/Address point only/)).toBeVisible({timeout:15000})
  await expect(page.locator('.leaflet-overlay-pane path')).toBeVisible()
})

test('public imagery and interactive 3D surroundings share the selected lot', async ({page}) => {
  await page.goto('http://localhost:3200')
  await page.getByRole('combobox',{name:'San Francisco address'}).fill('400 Van Ness Ave')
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
    '400 Van Ness Ave # 12345, Oakland',
    '400 Van Ness Ave Apt # 12345, CA 94612',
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
  const field = page.getByRole('combobox',{name:'San Francisco address'})
  await field.fill('400 Van Ness Ave, Oakland')
  await expect(page.getByRole('status')).toContainText(/San Francisco/)
  await expect(page.getByRole('listbox',{name:'Address matches',includeHidden:true}).getByRole('option')).toHaveCount(0)
  await field.press('Enter')
  await expect(page.getByRole('status')).toContainText(/San Francisco/)
  await expect(page.getByRole('heading',{name:/Van Ness/})).toHaveCount(0)
  await field.fill('400 Van Ness Ave, Apt 2B, S.F., California 94102-1234, USA')
  await field.press('Enter')
  await expect(page.getByRole('heading',{name:'400 Van Ness Ave'})).toBeVisible()
})

test('address and map view URLs restore on refresh and history navigation', async ({page}) => {
  await page.goto('http://localhost:3200')
  const field = page.getByRole('combobox',{name:'San Francisco address'})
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
  await page.getByRole('listbox',{name:'Address matches',includeHidden:true}).getByRole('option').first().click()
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

test('nearby places stay beside the map in every view and stack on small screens', async ({page}) => {
  await page.goto('http://localhost:3200/?address=400+Van+Ness+Ave&view=aerial')
  const panel = page.getByRole('complementary', {name:'Nearby'})
  await expect(panel).toBeVisible()
  await expect(panel).toContainText(/straight-line/i)
  const map = page.getByRole('region', {name:'Parcel map'})
  const bounds = await map.boundingBox()
  expect((await panel.boundingBox()).x).toBeGreaterThanOrEqual(bounds.x + bounds.width)
  for (const category of ['Hospital','Mall','Bus stop']) {
    await expect(panel.getByText(category, {exact:true})).toBeVisible()
  }
  await expect(panel.getByText(/^\d+(\.\d+)? (ft|mi)$/)).toHaveCount(3)
  const initial = await panel.innerText()
  for (const name of ['Streets','3D','Aerial']) {
    await page.getByRole('button',{name}).click()
    expect(await panel.innerText()).toBe(initial)
  }
  await page.setViewportSize({width:320,height:750})
  const mobile = await map.boundingBox()
  expect((await panel.boundingBox()).y).toBeGreaterThanOrEqual(mobile.y + mobile.height)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
})

test('nearby ranking uses geographic distance and formats feet and miles', async () => {
  const { nearest } = await import('./app/nearest.mjs')
  const origin = {latitude:'37.78', longitude:'-122.42'}
  const places = [
    {name:'North', lat:37.781, lon:-122.42},
    {name:'East', lat:37.78, lon:-122.4189}
  ]
  expect(nearest(origin,places)).toMatchObject({name:'East',distance:'317 ft'})
  expect(nearest(origin,[{name:'South',lat:37.76,lon:-122.42}])).toMatchObject({distance:'1.38 mi'})
  expect(nearest(origin,[])).toBeNull()
})

test('nearby results follow the selected address including an address without a lot', async ({page}) => {
  await page.goto('http://localhost:3200')
  const field = page.getByRole('combobox',{name:'San Francisco address'})
  const panel = page.getByRole('complementary',{name:'Nearby'})
  for (const [address,expected] of [
    ['400 Van Ness Ave', ['CPMC Van Ness Campus','0.49 mi','East Mall','0.66 mi','Van Ness Avenue & McAllister Street','275 ft']],
    ['41 Tacoma St', ["Saint Mary's Medical Center",'1.25 mi','City Center','1.56 mi','Clement Street & 14th Avenue','450 ft']]
  ]) {
    await field.fill(address)
    await field.press('Enter')
    for (const text of expected) await expect(panel.getByText(text,{exact:true})).toBeVisible()
  }
})

test('parcel card shows sourced zoning and approximate bounds above Nearby', async ({page}) => {
  await page.goto('http://localhost:3200/?address=400+Van+Ness+Ave&view=streets')
  const details = page.getByRole('complementary',{name:'Parcel details'})
  const nearby = page.getByRole('complementary',{name:'Nearby'})
  await expect(details).toContainText(/P · PUBLIC/i,{timeout:15000})
  // Independently projected the city's 0787001 polygon into UTM 10N.
  await expect(details).toContainText('365 × 540 ft')
  await expect(details).toContainText(/approximate/i)
  await expect(details).not.toContainText(/unresolved measurements|confirm frontage/i)
  await expect(details.getByRole('link',{name:/DataSF/})).toHaveAttribute('href',/acdm-wktn/)
  for (const width of [1280,320]) {
    await page.setViewportSize({width,height:800})
    const bounds = await details.boundingBox()
    expect((await nearby.boundingBox()).y).toBeGreaterThan(bounds.y + bounds.height)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
  await page.getByRole('combobox',{name:'San Francisco address'}).fill('41 Tacoma St')
  await page.keyboard.press('Enter')
  await expect(details).toContainText(/no parcel ID/i)
  await expect(details).not.toContainText(/PUBLIC|540 ft/i)
  await expect(nearby).toContainText('Clement Street')
})

test('parcel lookup failure keeps the location and leaves dimensions unresolved', async ({page}) => {
  await page.route('**/api/lot?*', route => route.fulfill({status:503,json:null}))
  await page.goto('http://localhost:3200/?address=400+Van+Ness+Ave')
  const card = page.getByRole('complementary',{name:'Parcel details'})
  await expect(card).toContainText(/unavailable/i)
  await expect(card).not.toContainText(/unresolved measurements|confirm frontage/i)
  await expect(card.getByRole('button',{name:'Explain zoning'})).toHaveCount(0)
  await expect(card).not.toContainText(/\d+ ft/)
  await expect(page.getByText(/Address point only/)).toBeVisible()
})

test('zoning help explains P on demand and Nearby fits compactly at 583px', async ({page}) => {
  await page.setViewportSize({width:583,height:854})
  await page.goto('http://localhost:3200/?address=400+Van+Ness+Ave&view=streets')
  const nearby = page.getByRole('complementary',{name:'Nearby'})
  await expect(nearby).toBeVisible()
  await page.evaluate(()=>document.fonts.ready)
  expect.soft((await nearby.boundingBox()).height).toBeLessThan(245)
  const info = page.getByRole('button',{name:'Explain zoning'})
  await expect(info).toHaveAttribute('aria-expanded','false',{timeout:15000})
  await info.click()
  await expect(page.getByText(/government-owned land/i)).toBeVisible()
  await expect(page.getByRole('link',{name:/Planning Code § 211/})).toHaveAttribute('href',/amlegal.com/)
  await info.press('Escape')
  await expect(info).toHaveAttribute('aria-expanded','false')
  await info.press('Enter')
  await expect(info).toHaveAttribute('aria-expanded','true')
  await info.click()
  await expect(page.getByText(/government-owned land/i)).toBeHidden()
})

test('Nearby links open the three measured pins in Google Maps', async ({page}) => {
  await page.goto('http://localhost:3200/?address=400+Van+Ness+Ave&view=streets')
  const card = page.getByRole('complementary',{name:'Nearby'})
  for (const [name,coords] of [
    ['CPMC Van Ness Campus','37.7860517,-122.4223676'],
    ['East Mall','37.7852807,-122.4289491'],
    ['Van Ness Avenue & McAllister Street','37.7798512,-122.42018']
  ]) {
    await expect.soft(card.getByRole('link',{name})).toHaveAttribute('href',
      'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(coords),{timeout:2000})
  }
  await expect(card.getByRole('link',{name:/OpenStreetMap/})).toHaveAttribute('href','https://www.openstreetmap.org/copyright')
})

test('zoning tooltip floats on hover and keyboard focus without moving Nearby', async ({page}) => {
  await page.setViewportSize({width:320,height:800})
  await page.goto('http://localhost:3200/?address=400+Van+Ness+Ave&view=streets')
  const info = page.getByRole('button',{name:'Explain zoning'})
  const tip = page.getByRole('tooltip')
  await info.scrollIntoViewIfNeeded()
  await page.evaluate(()=>document.fonts.ready)
  const nearby = page.getByRole('heading',{name:'Nearby'})
  const top = () => nearby.evaluate(el=>el.getBoundingClientRect().top + scrollY)
  const before = await top()
  await info.hover()
  await expect(tip).toBeVisible()
  await expect(info).toHaveAccessibleDescription(/government-owned land/)
  expect(await top()).toBe(before)
  const box = await tip.boundingBox()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(320)
  await page.mouse.move(0,0)
  await expect(tip).toBeHidden()
  await info.focus()
  await expect(tip).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tip).toBeHidden()
  await info.click()
  await expect(tip).toBeVisible()
  await nearby.click()
  await expect(tip).toBeHidden()
})

for (const failures of [1,2]) {
  test('425 Brannan recovers after '+failures+' failed parcel requests',async ({page}) => {
    let attempts = 0
    await page.route('**/api/lot?*',route => ++attempts <= failures
      ? route.fulfill({status:503,json:null}) : route.continue())
    const url = 'http://localhost:3200/?address=425+Brannan+St&id=366575&view=aerial'
    await page.goto(url)
    const retry = page.getByRole('button',{name:'Retry parcel lookup'})
    if (failures === 2) {
      await expect(retry).toBeVisible()
      expect(attempts).toBe(2)
      await retry.click()
    }
    await expect(page.getByText(/Approximate lot boundary · 3787033/)).toBeVisible({timeout:12000})
    await expect(page.getByText(/CMUO · CENTRAL SOMA/)).toBeVisible()
    await expect(page.getByRole('complementary',{name:'Parcel details'}).getByText('76 × 125 ft',{exact:true})).toBeVisible()
    await expect(retry).toBeHidden()
    await expect(page).toHaveURL(url)
    expect(attempts).toBe(failures+1)
  })
}

test('parcel analysis still verifies reviews through the API',async ({request}) => {
  const send = (action,review) => request.post('http://localhost:3200/api/research',{
    headers:{origin:'http://localhost:3200'},data:{address:'425 Brannan St',id:'366575',action,review}
  })
  const {task,prompt} = await (await send('prepare')).json()
  expect(task).toMatch(/425 Brannan St.*3787033/)
  const facts = JSON.parse(prompt.split('\n').at(-1))
  expect(facts.boundsFeet).toEqual([76,125])
  expect(facts.zoningCode).toBe('CMUO')
  const answer = {...facts,next:'survey',question:'Can a surveyor confirm frontage?'}
  expect((await (await send('check',{...answer,parcel:'0787001'})).json()).error).toContain('Parcel evidence changed')
  expect((await (await send('check',answer)).json()).draft).toContain('Surveyor — Can a surveyor confirm frontage?')
})

test('each address search starts with a local PermitClaus greeting',async ({page})=>{
  const messages = []
  await page.route('**/api/president',async route=>{
    messages.push(route.request().postDataJSON())
    await route.fulfill({json:{reply:'A follow-up reply'}})
  })
  await page.goto('http://localhost:3200/')
  const search = page.getByRole('combobox',{name:'San Francisco address'})
  const conversation = page.getByRole('log',{name:'Conversation'})
  await search.fill('425 Brannan St')
  await search.press('Enter')
  await expect(conversation).toContainText(/I’m PermitClaus.*425 Brannan St.*3787033/)
  const chat = page.getByRole('complementary',{name:'PermitClaus'})
  await expect(chat).toBeVisible()
  expect(messages).toHaveLength(0)
  await chat.getByRole('textbox').fill('Hello')
  await chat.getByRole('button',{name:'Send message'}).click()
  await expect(conversation).toContainText('A follow-up reply')
  await search.fill('425 Brannan St')
  await search.press('Enter')
  await expect(conversation).not.toContainText('A follow-up reply')
  await expect(conversation).toContainText('425 Brannan St')
  await search.fill('41 Tacoma St')
  await search.press('Enter')
  await expect(conversation).toContainText(/I’m PermitClaus.*41 Tacoma St/)
  await expect(conversation).not.toContainText(/425 Brannan St|3787033|null|undefined/)
  expect(messages).toHaveLength(1)
})

test('PermitClaus uses a white title on a festive red header',async ({page})=>{
  await page.goto('http://localhost:3200/?address=425+Brannan+St&id=366575&view=streets')
  const title = page.getByRole('heading',{name:'PermitClaus',exact:true})
  await expect(title).toHaveCSS('color','rgb(255, 255, 255)')
  await expect(title.locator('../..')).toHaveCSS('background-color','rgb(167, 35, 57)')
})

test('PermitClaus replaces manual panels and keeps chat with the current address',async ({page})=>{
  await page.setViewportSize({width:320,height:800})
  const messages = []
  await page.route('**/api/president',async route=>{
    messages.push(route.request().postDataJSON())
    await route.fulfill({json:{reply:'Reply for the selected parcel'}})
  })
  await page.goto('http://localhost:3200/?address=425+Brannan+St&id=366575&view=streets')
  const chat = page.getByRole('complementary',{name:'PermitClaus'})
  await expect(chat).toBeVisible()
  await expect(page.getByText(/Vercel Board|Copy Droid prompt|Check against DataSF|Run parcel analysis/)).toHaveCount(0)
  const field = chat.getByRole('textbox')
  const send = chat.getByRole('button',{name:'Send message'})
  await expect(send).toBeDisabled()
  await field.fill('Hi PermitClaus')
  await field.press('Enter')
  await expect(chat.getByRole('log')).toContainText('Reply for the selected parcel')
  expect(messages[0]).toMatchObject({address:'425 Brannan St',id:'366575',message:'Hi PermitClaus'})
  await page.getByRole('button',{name:'Streets'}).click()
  await page.getByRole('button',{name:'Aerial'}).click()
  await expect(chat).toContainText('Hi PermitClaus')
  await field.fill('Tell me more')
  await send.click()
  await expect(chat.getByText('Reply for the selected parcel',{exact:true})).toHaveCount(2)
  expect(messages[1].history).toHaveLength(3)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('combobox',{name:'San Francisco address'}).fill('41 Tacoma St')
  await page.keyboard.press('Enter')
  await expect(page.getByText(/no parcel ID/i)).toBeVisible()
  await expect(chat).not.toContainText('Hi PermitClaus')
})

test('PermitClaus keeps a failed message available for retry',async ({page})=>{
  await page.route('**/api/president',route=>route.fulfill({status:503,json:{error:'PermitClaus is unavailable.'}}))
  await page.goto('http://localhost:3200/?address=425+Brannan+St&id=366575&view=streets')
  const chat = page.getByRole('complementary',{name:'PermitClaus'})
  await expect(chat).toBeVisible()
  await chat.getByRole('textbox').fill('Hello')
  await chat.getByRole('button',{name:'Send message'}).click()
  await expect(chat.getByRole('alert')).toContainText('unavailable')
  await expect(chat.getByRole('textbox')).toHaveValue('Hello')
})

test('PermitClaus rejects cross-site, invalid address and empty messages before calling Factory',async ({request})=>{
  const url = 'http://localhost:3200/api/president'
  const headers = {origin:'http://localhost:3200'}
  const data = {address:'425 Brannan St',id:'366575',message:' '}
  expect((await request.post(url,{data,headers:{origin:'https://example.org'}})).status()).toBe(403)
  expect((await request.post(url,{data,headers})).status()).toBe(400)
  expect((await request.post(url,{data:{...data,address:'Oakland',message:'Hi'},headers})).status()).toBe(400)
})

test('analysis API rejects cross-site requests, outside addresses and unconfigured model execution',async ({request})=>{
  const url = 'http://localhost:3200/api/research'
  const headers = {origin:'http://localhost:3200'}
  const data = {action:'prepare',address:'400 Van Ness Ave, Oakland',id:'454341'}
  expect((await request.post(url,{data,headers:{origin:'https://example.org'}})).status()).toBe(403)
  expect((await request.post(url,{data,headers})).status()).toBe(400)
  expect((await request.post(url,{data:{...data,action:'run',address:'400 Van Ness Ave'},headers})).status()).toBe(403)
})

test('holiday decorations appear on the search and parcel pages without covering controls', async ({page}) => {
  await page.setViewportSize({width:320,height:800})
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('http://localhost:3200/')
  await expect(page.locator('h1 [data-holiday="hat"]')).toHaveCount(0)
  const checkDecorations = async () => {
    for (const kind of ['mistletoe','reindeer','candy-canes']) {
      const box = await page.locator(`[data-holiday="${kind}"]`).boundingBox()
      expect(box.width, kind).toBeLessThanOrEqual(36)
    }
    for (const name of ['hat','snow','mistletoe','reindeer','candy-canes']) {
      const decoration = page.locator(`[data-holiday="${name}"]`).first()
      await expect(decoration).toBeVisible()
      expect(await decoration.evaluate(element => !!element.closest('[aria-hidden="true"]'))).toBe(true)
      await expect(decoration).toHaveCSS('pointer-events','none')
    }
    expect(await page.locator('[data-holiday="snow"]').evaluate(snow => snow.getAnimations({subtree:true}).length)).toBe(0)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  }
  await checkDecorations()
  const search = page.getByRole('combobox',{name:'San Francisco address'})
  await search.fill('425 Brannan St')
  await page.getByRole('button',{name:'Search',exact:true}).click()
  await expect(page.getByRole('heading',{name:'425 Brannan St'})).toBeVisible()
  await checkDecorations()
  await page.getByRole('button',{name:'Streets'}).click()
  await expect(page).toHaveURL(/view=streets/)
})
