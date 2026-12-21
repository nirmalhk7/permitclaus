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
