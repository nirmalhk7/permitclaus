const { test, expect } = require('@playwright/test')

test.use({ channel: 'chrome', viewport: {width: 320, height: 800} })
const home = 'http://localhost:3200'
const residence = '/?address=100+2nd+Ave&id=301024'
const polygon = { type:'Polygon', coordinates:[[[-122.461,37.787],[-122.460,37.787],[-122.460,37.786],[-122.461,37.786],[-122.461,37.787]]] }

test.beforeEach(async ({page}) => {
  await page.route('**/api/lot?**', async route => {
    const id = new URL(route.request().url()).searchParams.get('id')
    const zoning = id === '0787001' ? 'P' : 'RH-1'
    await route.fulfill({json:{
      blklot:id, block_num:id.slice(0,4), lot_num:id.slice(4), zoning_code:zoning,
      shape:polygon, data_as_of:'2026-12-01T00:00:00.000',
    }})
  })
  await page.route(/https:\/\/(basemap\.nationalmap\.gov|tile\.openstreetmap\.org)\//, route => route.abort())
})

function brief(page) {
  return page.getByRole('region',{name:'Project brief'})
}

async function fillBrief(page, area, existing = 'home', intended = 'same') {
  await brief(page).getByLabel('Existing use').selectOption(existing)
  await brief(page).getByLabel('Intended use').selectOption(intended)
  await brief(page).getByLabel('Extra usable area (ft²)').fill(area)
  await brief(page).getByLabel('Priority').selectOption('parking')
}

test('saves separate local briefs using the address entry point at 320 px', async ({page}) => {
  await page.goto(home)
  const search = page.getByRole('combobox',{name:'San Francisco address'})
  await search.fill('100 2nd Ave')
  await search.press('Enter')
  await expect(brief(page)).toContainText('1361 / 038')
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).focus()
  await page.keyboard.press('Enter')
  await expect(brief(page)).toContainText('Brief saved')
  await page.getByRole('button',{name:'Streets'}).click()
  await page.reload()
  await expect(brief(page).getByLabel('Extra usable area (ft²)')).toHaveValue('200')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect([...new URL(page.url()).searchParams.keys()].sort()).toEqual(['address','id','view'])
  await brief(page).getByRole('button',{name:'New brief'}).click()
  await fillBrief(page,'250')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await brief(page).getByLabel('Saved briefs').selectOption({label:'Brief 1'})
  await expect(brief(page).getByLabel('Extra usable area (ft²)')).toHaveValue('200')
  await brief(page).getByRole('button',{name:'Delete brief'}).click()
  await page.reload()
  await expect(brief(page).getByLabel('Extra usable area (ft²)')).toHaveValue('250')
})

test('keeps goals isolated and routes unsupported and point-only scopes', async ({page}) => {
  await page.goto(home + residence)
  await fillBrief(page,'200','storefront')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await expect(brief(page)).toContainText('Ask SF Planning')
  await page.goto(home + '/?address=400+Van+Ness+Ave&id=454341')
  await expect(page.getByText(/Approximate lot boundary · 0787001/)).toBeVisible()
  await expect(brief(page)).toContainText('Outside the residential pilot')
  await expect(brief(page).getByLabel('Extra usable area (ft²)')).toHaveValue('')
  await page.goto(home + '/?address=41+Tacoma+St&id=503280')
  await expect(brief(page)).toContainText('Geometry is unavailable')
  await fillBrief(page,'190')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await expect(brief(page)).toContainText('Brief saved')
  await page.goto(home + '/?address=100+2nd+Ave&id=454341')
  await expect(brief(page)).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('No matches')
  await page.getByRole('combobox',{name:'San Francisco address'}).fill('400 Van Ness Ave, Oakland')
  await page.getByRole('combobox',{name:'San Francisco address'}).press('Enter')
  await expect(page.getByRole('status')).toContainText('No matches')
})

test('keeps a storage failure visible with the attempted goal', async ({page}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new Error('storage is full') }
  })
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await expect(brief(page)).toContainText('Unsaved')
  await expect(brief(page).getByLabel('Extra usable area (ft²)')).toHaveValue('200')
})

async function fillFact(region, name, value) {
  const control = region.getByLabel(name,{exact:true})
  if (await control.evaluate(element => element.tagName === 'SELECT')) await control.selectOption(value)
  else await control.fill(value)
  await region.getByLabel(name+' source',{exact:true}).selectOption('site')
  await region.getByLabel(name+' source date',{exact:true}).fill('2026-12-20')
  await region.getByLabel(name+' confidence',{exact:true}).selectOption('measured')
}

test('records provenance and reopens a professional check after a footprint edit', async ({page}) => {
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  const conditions = page.getByRole('region',{name:'Existing conditions'})
  await fillFact(conditions,'House footprint width (in)','360')
  await fillFact(conditions,'House footprint depth (in)','400')
  await fillFact(conditions,'Garage gross area (ft²)','240')
  await conditions.getByLabel('Professional role (optional)').fill('Architect')
  await conditions.getByLabel('Professional check date').fill('2026-12-20')
  await conditions.getByRole('button',{name:'Save existing conditions'}).click()
  await expect(conditions).toContainText('House footprint 1,000 ft². Garage net usable area unknown.')
  await expect(conditions).toContainText('Architect checked revision 2')
  await page.reload()
  await conditions.getByText('Edit existing conditions').click()
  await conditions.getByLabel('House footprint depth (in)',{exact:true}).fill('420')
  await conditions.getByRole('button',{name:'Save existing conditions'}).click()
  await expect(conditions).toContainText('House footprint 1,050 ft²')
  await expect(conditions).toContainText('Professional check pending')
})

test('compares usable gain, keeps both options, and reopens a stale choice', async ({page}) => {
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  const comparison = page.getByRole('region',{name:'Option comparison'})
  await comparison.getByLabel('Estimated conversion net gain (ft²)').fill('180')
  await comparison.getByLabel('Proposed addition footprint (ft²)').fill('220')
  await comparison.getByLabel('Option to investigate').selectOption('addition')
  await comparison.getByLabel('Reason for this choice').fill('Keep garage parking')
  await comparison.getByRole('button',{name:'Save comparison'}).focus()
  await page.keyboard.press('Enter')
  const conversion = comparison.getByRole('article',{name:'Attached garage conversion'})
  const addition = comparison.getByRole('article',{name:'One-story rear addition'})
  await expect(conversion).toContainText('20 ft² short of goal')
  await expect(addition).toContainText('Unknown against goal')
  await page.reload()
  await expect(comparison).toContainText('Selected for investigation')
  await expect(conversion.locator('[data-priority=true]')).toContainText('Parking')
  const first = await conversion.boundingBox()
  const second = await addition.boundingBox()
  expect(second.y).toBeGreaterThan(first.y + first.height)
  await brief(page).getByLabel('Priority').selectOption('yard')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await expect(comparison).toContainText('Revisit the previous choice')
  await expect(addition.locator('[data-priority=true]')).toContainText('Yard use')
  await expect(conversion).toContainText('20 ft² short of goal')
})

test('downloads the frozen review packet and opens it offline for print', async ({page, context}) => {
  const {pathToFileURL} = require('node:url')
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByLabel('Brief notes').fill('Private intake note')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  const comparison = page.getByRole('region',{name:'Option comparison'})
  await comparison.getByLabel('Estimated conversion net gain (ft²)').fill('180')
  await comparison.getByLabel('Option to investigate').selectOption('conversion')
  await comparison.getByLabel('Reason for this choice').fill('Private meeting note')
  await comparison.getByRole('button',{name:'Save comparison'}).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'Download review packet'}).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/revision-2\.html$/)
  const offline = await context.newPage()
  await context.setOffline(true)
  await offline.goto(pathToFileURL(await download.path()).href)
  await expect(offline.getByRole('heading',{name:'San Francisco review packet'})).toBeVisible()
  await expect(offline.getByText(/measured interior conditions/)).toBeVisible()
  await expect(offline.getByText('Private intake note')).toHaveCount(0)
  await expect(offline.getByText('Private meeting note')).toHaveCount(0)
  await offline.emulateMedia({media:'print'})
  expect(await offline.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect((await offline.pdf()).subarray(0,4).toString()).toBe('%PDF')
})
