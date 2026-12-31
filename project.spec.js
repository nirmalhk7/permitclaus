const { test, expect } = require('@playwright/test')

test.use({ channel: 'chrome', viewport: {width: 320, height: 800} })
const home = 'http://localhost:3200'
const residence = '/?address=100+2nd+Ave&id=301024'
const polygon = { type:'Polygon', coordinates:[[[-122.461,37.787],[-122.460,37.787],[-122.460,37.786],[-122.461,37.786],[-122.461,37.787]]] }

test.beforeEach(async ({page,context}) => {
  await page.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'))
  await context.route('**/api/lot?**', async route => {
    const id = new URL(route.request().url()).searchParams.get('id')
    const zoning = id === '0787001' ? 'P' : 'RM-1'
    await route.fulfill({json:{
      blklot:id, block_num:id.slice(0,4), lot_num:id.slice(4), zoning_code:zoning,
      shape:polygon, data_as_of:'2026-12-01T00:00:00.000',
    }})
  })
  await context.route(/https:\/\/(basemap\.nationalmap\.gov|tile\.openstreetmap\.org)\//, route => route.abort())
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

async function openSyntheticBrief(page) {
  const address = '100 Synthetic Survey Way'
  await page.route('**/api/search?**',route => route.fulfill({json:[{
    address,eas_baseid:'990000001',parcel_number:'9999001',latitude:'37.725',longitude:'-122.406',exact:true,
  }]}))
  await page.goto(home+'/?address='+encodeURIComponent(address)+'&id=990000001')
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
}

test('preserves an owner-reported garage area without treating it as a measurement', async ({page}) => {
  await openSyntheticBrief(page)
  const conditions = page.getByRole('region',{name:'Existing conditions'})
  const field = 'Garage net usable area (ft²)'
  await fillFact(conditions,field,'180')
  await conditions.getByLabel(field+' source',{exact:true}).selectOption('owner')
  await conditions.getByLabel(field+' confidence',{exact:true}).selectOption('reported')
  await conditions.getByRole('button',{name:'Save existing conditions'}).click()
  await expect(brief(page)).toContainText('Existing conditions saved')
  const comparison = page.getByRole('region',{name:'Option comparison'})
  const estimate = comparison.getByLabel('Estimated conversion net gain (ft²)')
  const save = comparison.getByRole('button',{name:'Save comparison'})
  await estimate.fill('190')
  await save.click()
  await expect(brief(page)).toContainText('Comparison saved')
  await page.reload()
  const question = 'Measure the net area available for conversion.'
  await expect(conditions).toContainText(question)
  await expect(conditions.getByLabel(field,{exact:true})).toHaveValue('180')
  await expect(estimate).toHaveValue('190')
  await expect(comparison.getByRole('article',{name:'Attached garage conversion'})).toContainText('190 ft² · 10 ft² short of goal')
  await save.click()
  await expect(brief(page)).toContainText('Comparison saved')
  const [packet] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download review packet'}).click()])
  const contents = await require('node:fs/promises').readFile(await packet.path(),'utf8')
  expect(contents).toContain('Measured garage net area Unknown')
  expect(contents).toContain('Estimated net gain 190 ft²')
  expect(contents).toContain('180 · Owner report · 2026-12-20 · Reported, needs verification')
  expect(contents).toContain(question)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('reopens a conversion estimate after correction of the measured gross garage area', async ({page}) => {
  await openSyntheticBrief(page)
  const conditions = page.getByRole('region',{name:'Existing conditions'})
  const gross = 'Garage gross area (ft²)'
  const net = 'Garage net usable area (ft²)'
  const saveConditions = conditions.getByRole('button',{name:'Save existing conditions'})
  await fillFact(conditions,gross,'220')
  await fillFact(conditions,net,'210')
  await saveConditions.click()
  const comparison = page.getByRole('region',{name:'Option comparison'})
  const estimate = comparison.getByLabel('Estimated conversion net gain (ft²)')
  const save = comparison.getByRole('button',{name:'Save comparison'})
  await estimate.fill('200')
  await comparison.getByLabel('Option to investigate').selectOption('conversion')
  await comparison.getByLabel('Reason for this choice').fill('Keep the yard')
  await save.click()
  const card = comparison.getByRole('article',{name:'Attached garage conversion'})
  await expect(card).toContainText('Meets area goal')
  await conditions.getByText('Edit existing conditions').click()
  await conditions.getByLabel(gross,{exact:true}).fill('120')
  await conditions.getByLabel(net,{exact:true}).clear()
  await saveConditions.click()
  await page.reload()
  const limit = 'exceeds the measured garage gross area of 120 ft²'
  await expect(estimate).toHaveValue('200')
  await expect(card).toContainText(limit)
  await expect(card).not.toContainText('Meets area goal')
  await save.click()
  await expect(brief(page).getByText('Unsaved. Conversion net gain '+limit+'.',{exact:true})).toBeVisible()
  const [packet] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download review packet'}).click()])
  const contents = await require('node:fs/promises').readFile(await packet.path(),'utf8')
  expect(contents).toContain(limit)
  expect(contents).toContain('Measured garage net area Unknown')
  expect(contents).toContain('Preferred path</strong> Undecided')
  await estimate.fill('120')
  await save.click()
  await expect(card).toContainText('120 ft² · 80 ft² short of goal')
  await expect(conditions).toContainText('Measure the net area available for conversion.')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('keeps a future-dated garage observation and professional check pending after reload', async ({page}) => {
  await page.clock.setFixedTime(new Date('2026-12-22T23:59:59Z'))
  await openSyntheticBrief(page)
  const conditions = page.getByRole('region',{name:'Existing conditions'})
  await fillFact(conditions,'Garage access','PRIVATE ACCESS DETAIL')
  await fillFact(conditions,'Garage clear headroom (in)','84')
  await conditions.getByLabel('Professional role (optional)').fill('Architect')
  await conditions.getByLabel('Professional check date').fill('2026-12-20')
  const save = conditions.getByRole('button',{name:'Save existing conditions'})
  await save.click()
  await expect(conditions).toContainText('Architect checked revision 2')
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(item => item.startsWith('permitclaus:briefs:v1:'))
    const data = JSON.parse(localStorage.getItem(key))
    const saved = data.projects.find(project => project.id === data.active).conditions
    saved.facts.access.date = '2026-12-23'
    saved.facts.headroom.date = '2026-12-23'
    saved.review.date = '2026-12-23'
    localStorage.setItem(key,JSON.stringify(data))
  })
  await page.reload()
  const access = 'Verify garage access during the site visit.'
  await expect(conditions).toContainText(access)
  await expect(conditions).toContainText('Measure clear garage headroom during the site visit.')
  await expect(conditions).toContainText('Professional check pending')
  const [packet] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download review packet'}).click()])
  const document = await require('node:fs/promises').readFile(await packet.path(),'utf8')
  expect(document).toContain(access)
  expect(document).toContain('Date pending verification')
  expect(document).not.toContain('PRIVATE ACCESS DETAIL')
  await conditions.getByText('Edit existing conditions').click()
  await conditions.getByLabel('Garage access source date').fill('2099-01-01')
  await save.click()
  await expect(brief(page).getByText(/Unsaved.*valid date on or before 2026-12-22/)).toBeVisible()
  await page.clock.setFixedTime(new Date('2026-12-23T00:00:00Z'))
  await page.reload()
  await expect(conditions).not.toContainText(access)
  await expect(conditions).toContainText('Architect checked revision 2 on 2026-12-23')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

for (const [before, after, firstReason, revisedReason, name, preparation] of [
  ['addition','conversion','Private note: preserve garage parking','Private note: preserve the yard',
    'Attached garage conversion','Verify existing use and document measured interior conditions'],
  ['conversion','addition','Private note: preserve the yard','Private note: preserve garage parking',
    'One-story rear addition','Document site dimensions and proposed footprint'],
]) {
  test('requires a fresh reason when switching from '+before+' to '+after, async ({page}) => {
    await openSyntheticBrief(page)
    const comparison = page.getByRole('region',{name:'Option comparison'})
    const selection = comparison.getByLabel('Option to investigate')
    const reason = comparison.getByLabel('Reason for this choice')
    const save = comparison.getByRole('button',{name:'Save comparison'})
    await selection.selectOption(before)
    await reason.fill(firstReason)
    await save.click()
    await page.reload()
    await selection.selectOption(before)
    await expect(reason).toHaveValue(firstReason)

    const history = page.getByRole('region',{name:'Project history'})
    await history.getByText('Record professional scenario review').click()
    await history.getByLabel('Reviewer role').selectOption('Architect')
    await history.getByLabel('Signoff date').fill('2026-12-22')
    await history.getByLabel('Next action').fill('Confirm this scope')
    await history.getByRole('button',{name:'Save professional review'}).click()
    const exportPacket = page.getByRole('button',{name:'Download review packet'})
    await Promise.all([page.waitForEvent('download'),exportPacket.click()])

    await selection.selectOption(after)
    await expect(reason).toHaveValue('')
    await save.click()
    await expect(comparison).toContainText('Selected for investigation on revision 2.')
    await reason.fill(revisedReason)
    await save.click()
    await page.reload()
    await expect(selection).toHaveValue(after)
    await expect(reason).toHaveValue(revisedReason)
    await expect(comparison).toContainText('Selected for investigation on revision 3.')
    await expect(history).toContainText('Professional scenario review pending.')
    const previous = history.locator('details').filter({hasText:/Revision 2.*Superseded packet/})
    await previous.locator('summary').click()
    await expect(previous).toContainText(firstReason)
    await expect(previous).toContainText('Confirm this scope')
    const [packet] = await Promise.all([page.waitForEvent('download'),exportPacket.click()])
    const contents = await require('node:fs/promises').readFile(await packet.path(),'utf8')
    expect(contents).toContain('Preferred path</strong> '+name)
    expect(contents).toContain(preparation)
    expect(contents).toContain('Professional scenario review pending.')
    expect(contents).toContain('SF Planning')
    expect(contents).toContain('DBI building permit review')
    expect(contents.match(/Cost and budget · Unknown · no cost source recorded/g)).toHaveLength(2)
    expect(contents).not.toContain('Private note')
    await reason.fill(revisedReason+' after review')
    await save.click()
    await page.reload()
    await expect(selection).toHaveValue(after)
    await expect(reason).toHaveValue(revisedReason+' after review')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  })
}

test('preserves a packet downloaded in another tab when saving a changed goal', async ({page,context}) => {
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  const other = await context.newPage()
  await other.goto(home + residence)
  await Promise.all([other.waitForEvent('download'),other.getByRole('button',{name:'Download review packet'}).click()])
  await other.close()
  await brief(page).getByLabel('Extra usable area (ft²)').fill('275')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await page.reload()
  await expect(brief(page).getByLabel('Extra usable area (ft²)')).toHaveValue('275')
  await expect(page.getByText(/Revision 1.*Superseded packet/)).toBeVisible()
})

test('downloads the frozen review packet and opens it offline for print', async ({page, context}, testInfo) => {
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
  const packetPath = testInfo.outputPath('packet.html')
  await download.saveAs(packetPath)
  const offline = await context.newPage()
  await context.setOffline(true)
  await offline.goto(pathToFileURL(packetPath).href)
  await expect(offline.getByRole('heading',{name:'San Francisco review packet'})).toBeVisible()
  await expect(offline.getByText(/measured interior conditions/)).toBeVisible()
  await expect(offline.getByText('Private intake note')).toHaveCount(0)
  await expect(offline.getByText('Private meeting note')).toHaveCount(0)
  await offline.emulateMedia({media:'print'})
  expect(await offline.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect((await offline.pdf()).subarray(0,4).toString()).toBe('%PDF')
})

test('reopens a reviewed option and marks the old packet superseded after a site correction', async ({page}) => {
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  const conditions = page.getByRole('region',{name:'Existing conditions'})
  await fillFact(conditions,'Garage net usable area (ft²)','210')
  await conditions.getByRole('button',{name:'Save existing conditions'}).click()
  const comparison = page.getByRole('region',{name:'Option comparison'})
  await comparison.getByLabel('Estimated conversion net gain (ft²)').fill('210')
  await comparison.getByLabel('Option to investigate').selectOption('conversion')
  await comparison.getByLabel('Reason for this choice').fill('Retain rear yard')
  await comparison.getByRole('button',{name:'Save comparison'}).click()
  const history = page.getByRole('region',{name:'Project history'})
  const other = await page.context().newPage()
  await other.goto(home + residence)
  await expect(other.getByRole('region',{name:'Project history'})).toContainText('Professional scenario review pending')
  await history.getByText('Record professional scenario review').click()
  await history.getByLabel('Reviewer role').selectOption('Architect')
  await history.getByLabel('Signoff date').fill('2026-12-20')
  await history.getByLabel('Next action').fill('Confirm on site')
  await history.getByRole('button',{name:'Save professional review'}).click()
  await expect(history).toContainText('Professional scenario review recorded')
  const [packet] = await Promise.all([other.waitForEvent('download'),other.getByRole('button',{name:'Download review packet'}).click()])
  const contents = await require('node:fs/promises').readFile(await packet.path(),'utf8')
  expect(contents).toContain('Professional scenario review recorded on 2026-12-20')
  await other.close()
  await conditions.getByText('Edit existing conditions').click()
  await conditions.getByLabel('Garage net usable area (ft²)',{exact:true}).fill('180')
  await conditions.getByRole('button',{name:'Save existing conditions'}).click()
  await page.reload()
  await expect(comparison).toContainText('Revisit the previous choice')
  await expect(comparison).toContainText('updated measured garage area')
  await expect(history).toContainText('Professional scenario review pending')
  await history.getByText(/Revision 4/).click()
  await expect(history.getByRole('row',{name:/Garage net usable area/})).toContainText(/210.*180/)
  await expect(history.getByText(/Revision 3.*Superseded packet/)).toBeVisible()
})

async function openSurveyBrief(page, {
  overlays = [], zoningReferences = () => [], zoning = () => 'RH-1',
  zoningStatus = () => 'matched', heightPublication = () => '2026-12-19',
} = {}) {
  await page.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'))
  const synthetic = {
    address:'100 Synthetic Survey Way', eas_baseid:'990000001', parcel_number:'9999001',
    zip_code:'94134', latitude:'37.725', longitude:'-122.406', exact:true,
  }
  await page.route('**/api/search?**',route => route.fulfill({json:[synthetic]}))
  await page.route('**/api/lot?**',route => route.fulfill({json:{
    blklot:synthetic.parcel_number,block_num:'9999',lot_num:'001',zoning_code:zoning(),shape:polygon,
  }}))
  await page.route('**/api/evidence?**', async route => {
    const input = new URL(route.request().url()).searchParams
    const source = values => ({
      status:'matched',scope:'parcel intersection',values,datasetOrSection:'Synthetic test fixture',
      sourceDate:'2026-12-19',retrievedAt:'2026-12-21',url:'https://data.sf.gov/d/acdm-wktn',
    })
    const status = zoningStatus()
    const zoningRecord = {...source(status === 'matched' ? [zoning()] : []),status}
    await route.fulfill({json:{
      parcelId:synthetic.parcel_number,revision:input.get('revision'),
      sources:{parcel:{...zoningRecord,scope:'parcel boundary'},zoning:{...zoningRecord,references:zoningReferences()},height:{...source(['40-X']),sourceDate:heightPublication()},
        special:overlays.length ? source(overlays) : {...source([]),status:'no-matches'},rule:{...source([]),status:'unavailable'}},
    }})
  })
  await page.goto(home+'/?address=100+Synthetic+Survey+Way&id='+synthetic.eas_baseid)
  await expect(page.getByRole('heading',{name:synthetic.address})).toBeVisible()
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await page.getByRole('button',{name:'Load city evidence'}).click()
  return synthetic
}

async function saveFixtureYard(page) {
  const yard = page.getByRole('region',{name:'Reviewed rear-yard constraint'})
  await yard.getByText('Enter reviewed survey and rule').click()
  await yard.getByLabel(/Survey confirms/).check()
  await yard.getByLabel(/Verified no other structures/).check()
  const fields = {
    'Survey and orientation reference':'Measured fixture survey',
    'Modeled addition plan sheet and revision':'A1 rev A',
    'Measured parcel width (in)':'300','Measured parcel depth (in)':'1000',
    'House offset from left parcel edge (in)':'0','House offset from front parcel edge (in)':'50',
    'Measured house width (in)':'300','Measured house depth (in)':'530',
    'Addition offset from left parcel edge (in)':'40','Addition width (in)':'180','Addition depth (in)':'144',
    'Reviewed required rear-yard depth (in)':'300','Controlling source URL':'https://codelibrary.amlegal.com:443/codes/san_francisco/latest/sf_planning/0-0-0-18322',
    'Planning Code section or controlling document':'§ 134','Controlling text':'Synthetic limitation',
    'Effective rule version':'2026-1','Rule effective date':'2026-01-01',
    'Qualified reviewer role':'Architect','Applicability rationale':'Synthetic measured case',
  }
  for (const [label,value] of Object.entries(fields)) await yard.getByLabel(label,{exact:true}).fill(value)
  await yard.getByRole('button',{name:'Save reviewed yard case'}).click()
  return yard
}

test('checks a reviewed surveyed addition from the parcel and includes its diagram in the packet', async ({page}) => {
  const synthetic = await openSurveyBrief(page)
  await expect(page.getByRole('region',{name:'Next evidence decision'})).toContainText('revision')
  const evidence = page.getByRole('region',{name:'Project evidence'})
  await evidence.getByText(/1 open evidence question/).click()
  await expect(evidence).toContainText('What is the verified effective version')
  const yard = await saveFixtureYard(page)
  await expect(yard.getByRole('img',{name:'Reviewed rear-yard plan'})).toBeVisible()
  const nextDecision = page.getByRole('region',{name:'Next evidence decision'})
  await expect(nextDecision).toContainText('120 in available')
  await expect(nextDecision).toContainText('Measured fixture survey')
  await nextDecision.getByLabel('Survey available-depth range minimum (in)').fill('119')
  await nextDecision.getByLabel('Maximum (in)').fill('150')
  await expect(nextDecision).toContainText('range crosses')
  await expect(yard.getByText('24 in of overlap with the reviewed yard',{exact:true})).toBeVisible()
  const checks = page.getByRole('region',{name:'What separates the options'})
  await expect(checks).toContainText('overlaps the reviewed rear-yard line by 24 in')
  await expect(checks).toContainText('Confirm the rectangle matches the area estimate.')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'Download review packet'}).click(),
  ])
  const document = await require('node:fs/promises').readFile(await download.path(),'utf8')
  expect(document).toContain(synthetic.address)
  expect(document).toContain('Synthetic test fixture')
  expect(document).toContain('24 in overlap')
  expect(document).toContain('Next evidence decision')
  expect(document).toContain('Measured fixture survey')
  expect(document).toContain('https://codelibrary.amlegal.com:443/codes/san_francisco/latest/sf_planning/0-0-0-18322')
  expect(document).toContain('fees and timing remain unknown')
  expect(document).toContain('<svg role="img"')
  await page.clock.setFixedTime(new Date('2027-07-01T12:00:00Z'))
  const [later] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'Download review packet'}).click(),
  ])
  const expired = await require('node:fs/promises').readFile(await later.path(),'utf8')
  expect(expired).not.toContain('<svg role="img"')
  expect(expired).toContain('180-day review threshold')
  await page.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'))
  const comparison = page.getByRole('region',{name:'Option comparison'})
  await comparison.getByLabel('Proposed addition footprint (ft²)').fill('180')
  await comparison.getByLabel('Estimated addition net gain (ft²)').fill('130')
  await comparison.getByLabel('Estimated footprint plan sheet and revision').fill('A1 rev A')
  await comparison.getByRole('button',{name:'Save comparison'}).click()
  await expect(comparison).toContainText('Areas agree to 0.01 ft² on A1 rev A.')
  await evidence.getByRole('button',{name:'Refresh city evidence'}).click()
  await expect(evidence.getByRole('button',{name:'Refresh city evidence'})).toBeEnabled()
  await yard.getByText('Edit reviewed survey and rule').click()
  await yard.getByLabel('Measured parcel depth (in)').fill('1024')
  await yard.getByLabel('Modeled addition plan sheet and revision').fill('A1 rev B')
  await yard.getByRole('button',{name:'Save reviewed yard case'}).click()
  await expect(checks).toHaveCount(0)
  await expect(comparison).toContainText('Plan evidence needs review.')
  const history = page.getByRole('region',{name:'Project history'})
  await history.getByText(/Revision 5/).click()
  await expect(history.getByRole('row',{name:/Measured parcel depth/})).toContainText(/1000.*1024/)
  const legacyUrl = 'https://codelibrary.amlegal.com/codes/chicago/latest/chicago_il/0-0-0-18322'
  await page.evaluate((url) => {
    const key = Object.keys(localStorage).find(item => item.startsWith('permitclaus:briefs:v1:'))
    const records = JSON.parse(localStorage.getItem(key))
    const active = records.projects.find(item => item.id === records.active)
    active.rearYard.rule.sourceUrl = url
    active.evidence.sources.rule.url = url
    localStorage.setItem(key,JSON.stringify(records))
  },legacyUrl)
  await page.reload()
  await expect(page.getByText('24 in of overlap with the reviewed yard',{exact:true})).toHaveCount(0)
  const [legacyDownload] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download review packet'}).click()])
  const legacyPacket = await require('node:fs/promises').readFile(await legacyDownload.path(),'utf8')
  expect(legacyPacket).not.toContain(legacyUrl)
  expect(legacyPacket).toContain('Unverified legacy rule')
})

test('reopens the overlay review after the surveyed proposal moves on a new plan revision', async ({page}) => {
  await openSurveyBrief(page,{overlays:['Synthetic overlay district']})
  const yard = await saveFixtureYard(page)
  const evidence = page.getByRole('region',{name:'Project evidence'})
  const overlay = evidence.getByRole('region',{name:'Mapped special-use districts'})
  const findings = evidence.getByText(/Review sources and dispositions/)
  await findings.click()
  await overlay.getByText('Record professional disposition').click()
  await overlay.getByLabel('Disposition').selectOption('reviewed')
  await overlay.getByLabel('Reviewer role').fill('Architect')
  await overlay.getByLabel('Rationale and supporting provision').fill('Synthetic west plan only')
  await overlay.getByLabel('Expires').fill('2027-01-10')
  await overlay.getByRole('button',{name:'Record review'}).click()
  await expect(overlay).toContainText('Professionally reviewed')
  await expect(yard.getByRole('img',{name:'Reviewed rear-yard plan'})).toBeVisible()

  await yard.getByText('Edit reviewed survey and rule').click()
  await yard.getByLabel('Addition offset from left parcel edge (in)').fill('60')
  await yard.getByLabel('Modeled addition plan sheet and revision').fill('A1 rev B')
  await yard.getByRole('button',{name:'Save reviewed yard case'}).click()
  await expect(brief(page)).toContainText('Reviewed yard case saved')
  await page.reload()
  await findings.click()
  await expect(overlay).toContainText(/Open question.*Which special-use districts apply/)
  await expect(overlay).not.toContainText('Professionally reviewed')
  await expect(yard.getByRole('img',{name:'Reviewed rear-yard plan'})).toHaveCount(0)
  await evidence.getByText('Earlier professional dispositions').click()
  await expect(evidence.getByText(/Revision 3.*Synthetic west plan only/)).toBeVisible()
  const [packet] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download review packet'}).click()])
  const document = await require('node:fs/promises').readFile(await packet.path(),'utf8')
  expect(document).toContain('Which special-use districts apply to the proposed work')
  expect(document).toContain('Modeled plan: A1 rev B')
  expect(document).not.toContain('Synthetic west plan only')
  expect(document).not.toContain('<svg role="img"')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('reopens a reviewed comparison when a mapped zoning citation changes', async ({page}) => {
  const code = 'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-'
  const original = {label:'RH-1',section:'209.1',url:code+'19790#rid-0-0-0-20077'}
  let references = [original]
  await openSurveyBrief(page,{zoningReferences:() => references})
  const evidence = page.getByRole('region',{name:'Project evidence'})
  const findings = evidence.getByText(/Review sources and dispositions/)
  await findings.click()
  const zoning = evidence.getByRole('region',{name:'Mapped zoning districts'})
  await expect(zoning.getByRole('link',{name:'RH-1 · §209.1'})).toHaveAttribute('href',original.url)
  const comparison = page.getByRole('region',{name:'Option comparison'})
  await comparison.getByLabel('Option to investigate').selectOption('addition')
  await comparison.getByLabel('Reason for this choice').fill('PRIVATE CHOICE')
  await comparison.getByRole('button',{name:'Save comparison'}).click()
  const history = page.getByRole('region',{name:'Project history'})
  await history.getByText('Record professional scenario review').click()
  await history.getByLabel('Reviewer role').selectOption('Architect')
  await history.getByLabel('Signoff date').fill('2026-12-22')
  await history.getByLabel('Next action').fill('PRIVATE CONFIRMATION')
  await history.getByRole('button',{name:'Save professional review'}).click()
  const download = page.getByRole('button',{name:'Download review packet'})
  await Promise.all([page.waitForEvent('download'),download.click()])
  const revised = {...original,url:code+'19790#rid-0-0-0-60331'}
  references = [revised,revised]
  await evidence.getByRole('button',{name:'Refresh city evidence'}).click()
  await expect(history).toContainText('Professional scenario review pending')
  await page.reload()
  await history.getByText(/Revision 4/).click()
  const change = history.getByRole('row',{name:'Mapped zoning',exact:false})
  await expect(change).toContainText(original.url)
  await expect(change).toContainText(revised.url)
  await expect(history.getByText(/Revision 3.*Superseded packet/)).toBeVisible()
  await findings.click()
  await expect(zoning.getByRole('link',{name:'RH-1 · §209.1'})).toHaveAttribute('href',revised.url)
  const [packet] = await Promise.all([page.waitForEvent('download'),download.click()])
  const document = await require('node:fs/promises').readFile(await packet.path(),'utf8')
  expect(document).toContain('Mapped zoning citation for review')
  expect(document).toContain('href="'+revised.url+'"')
  expect(document).not.toContain(original.url)
  expect(document).not.toContain('PRIVATE')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('requires explicit reconciliation when a saved parcel scope changes before export', async ({page}) => {
  let district = 'RH-1'
  await openSurveyBrief(page,{zoning:() => district})
  await expect(page.getByRole('button',{name:'Refresh city evidence'})).toBeVisible()
  const comparison = page.getByRole('region',{name:'Option comparison'})
  const history = page.getByRole('region',{name:'Project history'})
  const download = page.getByRole('button',{name:'Download review packet'})
  await comparison.getByLabel('Option to investigate').selectOption('addition')
  await comparison.getByLabel('Reason for this choice').fill('PRIVATE CHOICE')
  await comparison.getByRole('button',{name:'Save comparison'}).click()
  await history.getByText('Record professional scenario review').click()
  await history.getByLabel('Reviewer role').selectOption('Architect')
  await history.getByLabel('Signoff date').fill('2026-12-22')
  await history.getByLabel('Next action').fill('PRIVATE CONFIRMATION')
  await history.getByRole('button',{name:'Save professional review'}).click()
  await Promise.all([page.waitForEvent('download'),download.click()])

  district = 'P'
  await page.reload()
  await expect(comparison).toHaveCount(0)
  const [stale] = await Promise.all([page.waitForEvent('download'),download.click()])
  const contents = await require('node:fs/promises').readFile(await stale.path(),'utf8')
  expect(contents).toContain('Reconcile the parcel scope')
  expect(contents).not.toMatch(/Candidate options|Preferred path|Professional scenario review recorded on|PRIVATE/)
  await expect(history.getByText('Record professional scenario review')).toHaveCount(0)

  await brief(page).getByLabel('Extra usable area (ft²)').fill('230')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await page.reload()
  const reconciliation = page.getByRole('region',{name:'Parcel scope reconciliation'})
  await expect(reconciliation).toContainText('Saved zoning RH-1')
  await expect(reconciliation).toContainText('Current zoning P')
  await reconciliation.getByRole('button',{name:'Use current parcel scope'}).click()
  await expect(reconciliation).toHaveCount(0)
  await page.reload()
  await expect(comparison).toHaveCount(0)
  await history.getByText(/Revision 5/).click()
  await expect(history.getByRole('row',{name:/Parcel zoning/})).toContainText(/RH-1.*P/)
  await expect(history.getByText(/Revision 3.*Superseded packet/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('keeps confirmed pilot exclusion through a failed zoning refresh and reload', async ({page}) => {
  let district = 'RH-1'
  let status = 'matched'
  await openSurveyBrief(page,{zoning:() => district,zoningStatus:() => status})
  const evidence = page.getByRole('region',{name:'Project evidence'})
  const refresh = evidence.getByRole('button',{name:'Refresh city evidence'})
  await expect(refresh).toBeVisible()
  district = 'RH-2'
  await page.reload()
  await page.getByRole('button',{name:'Use current parcel scope'}).click()
  await evidence.getByRole('button',{name:'Load city evidence'}).click()
  await expect(refresh).toBeVisible()
  await expect(brief(page)).toContainText('Outside the residential pilot')
  status = 'timeout'
  await refresh.click()
  await evidence.getByText(/Review sources and dispositions/).click()
  const zoning = evidence.getByRole('region',{name:'Mapped zoning districts'})
  await expect(zoning).toContainText('Request timed out')
  await expect(page.getByRole('region',{name:'Option comparison'})).toHaveCount(0)
  await page.reload()
  await expect(evidence).toContainText('Earlier parcel and zoning evidence placed this project outside')
  await expect(page.getByText('Record professional scenario review')).toHaveCount(0)
  const [packet] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download review packet'}).click()])
  const contents = await require('node:fs/promises').readFile(await packet.path(),'utf8')
  expect(contents).toContain('Earlier parcel and zoning evidence placed this project outside')
  expect(contents).not.toMatch(/Candidate options|Professional scenario review recorded on/)
  status = 'matched'
  await refresh.click()
  await evidence.getByText(/Review sources and dispositions/).click()
  await expect(zoning).toContainText('Records returned · RH-2')
  await expect(page.getByRole('region',{name:'Option comparison'})).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('retains unsaved brief edits while parcel evidence loads', async ({page}) => {
  let release
  const held = new Promise(resolve => { release = resolve })
  await page.route('**/api/evidence?**', async route => {
    await held
    const query = new URL(route.request().url()).searchParams
    await route.fulfill({json:{parcelId:'1361038',revision:query.get('revision'),sources:{}}})
  })
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await page.getByRole('button',{name:'Load city evidence'}).click()
  const area = brief(page).getByLabel('Extra usable area (ft²)')
  await area.fill('275')
  const footprint = page.getByRole('region',{name:'Existing conditions'}).getByLabel('House footprint width (in)',{exact:true})
  await footprint.fill('302')
  const estimate = page.getByLabel('Estimated conversion net gain (ft²)')
  await estimate.fill('240')
  release()

  await expect(page.getByRole('button',{name:'Refresh city evidence'})).toBeVisible()
  await expect(area).toHaveValue('275')
  await expect(footprint).toHaveValue('302')
  await expect(estimate).toHaveValue('240')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await page.reload()
  await expect(area).toHaveValue('275')
})

test('clears the evidence loading status when saving a newer brief revision', async ({page}) => {
  await page.route('**/api/evidence?**', () => {})
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  const evidence = page.getByRole('region',{name:'Project evidence'})
  await evidence.getByRole('button',{name:'Load city evidence'}).click()
  await expect(evidence.getByRole('status')).toContainText('Retrieving official parcel evidence')
  await brief(page).getByLabel('Extra usable area (ft²)').fill('275')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await expect(evidence.getByRole('status')).toBeEmpty()
})

test('clears pending evidence status when a newer brief supersedes it', async ({page}) => {
  let requests = 0
  await page.route('**/api/evidence?**', route => {
    requests++
    if (requests === 1) return
    const revision = new URL(route.request().url()).searchParams.get('revision')
    return route.fulfill({json:{parcelId:'1361038',revision,sources:{}}})
  })
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  const evidence = page.getByRole('region',{name:'Project evidence'})
  await evidence.getByRole('button',{name:'Load city evidence'}).click()
  await expect(evidence.getByRole('status')).toContainText('Retrieving official parcel evidence')
  await expect.poll(() => requests).toBe(1)
  await brief(page).getByLabel('Extra usable area (ft²)').fill('275')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await expect(evidence.getByRole('status')).toBeEmpty()
  await evidence.getByRole('button',{name:'Load city evidence'}).click()
  await expect.poll(() => requests).toBe(2)
  await expect(evidence.getByRole('button',{name:'Refresh city evidence'})).toBeVisible()
})

test('a delayed lot lookup cannot attach a previous project to a new parcel', async ({page}) => {
  let release
  const held = new Promise(resolve => { release = resolve })
  await page.route('**/api/lot?id=1361038&details=1',async route => {
    await held
    await route.fulfill({json:{blklot:'1361038',block_num:'1361',lot_num:'038',zoning_code:'RH-1',shape:polygon}}).catch(() => {})
  })
  await page.goto(home + residence)
  const search = page.getByRole('combobox',{name:'San Francisco address'})
  await expect(page.getByRole('heading',{name:'100 2nd Ave'})).toBeVisible()
  await search.fill('400 Van Ness Ave')
  await search.press('Enter')
  await expect(brief(page)).toContainText('0787 / 001')
  release()
  await expect(brief(page)).toContainText('Outside the residential pilot')
  await expect(brief(page).getByLabel('Extra usable area (ft²)')).toHaveValue('')
})

test('keeps paid pilot references private and deletes the local log', async ({page}) => {
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await page.getByText('Private pilot log',{exact:true}).click()
  for (const job of ['order-a','order-a','order-b']) {
    await page.getByLabel('Anonymous firm code').fill('firm-private')
    await page.getByLabel('Anonymous job code').fill(job)
    await page.getByLabel('Manually confirmed paid order').check()
    await page.getByLabel('Private confirmation reference').fill('private-payment-marker')
    await page.getByRole('button',{name:'Save pilot outcome'}).click()
  }
  await expect(page.getByText(/1 paying firms · 2 distinct paid orders · 1 repeat orders/)).toBeVisible()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'Export anonymous outcomes'}).click(),
  ])
  const text = await require('node:fs/promises').readFile(await download.path(),'utf8')
  expect(text).not.toMatch(/private-payment-marker|firm-private|order-[ab]|1361038/)
  expect(JSON.parse(text)).toHaveLength(3)
  await page.getByRole('button',{name:'Delete pilot log',exact:true}).click()
  await page.getByRole('button',{name:'Confirm delete pilot log'}).click()
  await expect(page.getByText('Pilot log deleted from this device.')).toBeVisible()
})

test('a city point shape remains a point with geometry disabled', async ({page}) => {
  await page.route('**/api/lot?id=1361038&details=1', route => route.fulfill({json:{
    blklot:'1361038',block_num:'1361',lot_num:'038',zoning_code:'RH-1',
    shape:{type:'Point',coordinates:[-122.4602137,37.7866256]},
  }}))
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await expect(page.getByText(/Address point only · Lot boundary unavailable/)).toBeVisible()
  await expect(brief(page)).toContainText('Geometry is unavailable')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  await expect(page.getByRole('region',{name:'Option comparison'})).toHaveCount(0)
})

test('keyboard disambiguates the two Montgomery addresses without carrying the local goal', async ({page}) => {
  await page.goto(home+'/?address=100+Montgomery+St')
  await expect(page.getByText('Select the matching parcel.')).toBeVisible()
  const choices = page.getByRole('listbox',{name:'Address matches'})
  await expect(choices.getByRole('option',{name:/94129/})).toBeVisible()
  await expect(choices.getByRole('option',{name:/94104/})).toBeVisible()
  const search = page.getByRole('combobox',{name:'San Francisco address'})
  await search.fill('100 Montgomery St, San Francisco, CA 94129')
  await search.press('Enter')
  await expect(page).toHaveURL(/id=487311/)
  await fillBrief(page,'175')
  await brief(page).getByRole('button',{name:'Save brief'}).press('Enter')
  await search.fill('100 Montgomery St, San Francisco, CA 94104')
  await search.press('Enter')
  await expect(page).toHaveURL(/id=453519/)
  await expect(brief(page).getByLabel('Extra usable area (ft²)')).toHaveValue('')
  await page.goBack()
  await expect(brief(page).getByLabel('Extra usable area (ft²)')).toHaveValue('175')
})

test('315 Edna shows public-record fixture conflicts and distinguishes a timeout from an empty query', async ({page}) => {
  const {fixtureEvidence} = await import('./fixtures/parcel-evidence/load.mjs')
  let variant
  await page.route('**/api/lot?**', route => route.fulfill({json:{
    blklot:'3141007',block_num:'3141',lot_num:'007',zoning_code:'RH-1',shape:polygon,
  }}))
  await page.route('**/api/evidence?**', async route => {
    const revision = new URL(route.request().url()).searchParams.get('revision')
    await route.fulfill({json:await fixtureEvidence('3141007',{variant,revision})})
  })
  await page.goto(home+'/?address=315+Edna+St&id=354944')
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  const evidence = page.getByRole('region',{name:'Project evidence'})
  await evidence.getByRole('button',{name:'Load city evidence'}).click()
  await evidence.getByText(/Review sources and dispositions/).click()
  await expect(evidence).toContainText('Family and Senior Housing Opportunity')
  await expect(evidence).toContainText(/compound or multiple mapped labels/)
  const special = evidence.getByRole('region',{name:'Mapped special-use districts'})
  variant = 'timeout'
  await evidence.getByRole('button',{name:'Refresh city evidence'}).click()
  await expect(special).toContainText('Request timed out')
  variant = 'zero'
  await evidence.getByRole('button',{name:'Refresh city evidence'}).click()
  await expect(special).toContainText('Query returned zero matches')
  await expect(page.getByRole('img',{name:'Reviewed rear-yard plan'})).toHaveCount(0)
})

test('shows the area tradeoff and keeps a same-value provenance correction visible after reload', async ({page}) => {
  await page.goto(home + residence)
  await fillBrief(page,'200')
  await brief(page).getByRole('button',{name:'Save brief'}).click()
  const conditions = page.getByRole('region',{name:'Existing conditions'})
  const garage = 'Garage net usable area (ft²)'
  await fillFact(conditions,garage,'180')
  await conditions.getByLabel(garage+' source',{exact:true}).selectOption('owner')
  await conditions.getByLabel(garage+' confidence',{exact:true}).selectOption('reported')
  await conditions.getByRole('button',{name:'Save existing conditions'}).click()
  const comparison = page.getByRole('region',{name:'Option comparison'})
  const checks = comparison.getByRole('region',{name:'What separates the options'})
  await expect(checks).toHaveCount(0)
  await comparison.getByLabel('Estimated conversion net gain (ft²)').fill('180')
  await comparison.getByLabel('Estimated addition net gain (ft²)').fill('215')
  await comparison.getByRole('button',{name:'Save comparison'}).click()
  await expect(checks).toContainText(/estimated at 215 ft² against the 200 ft² goal.*estimated at 180 ft²/)
  await conditions.getByText('Edit existing conditions').click()
  await conditions.getByLabel(garage+' source',{exact:true}).selectOption('site')
  await conditions.getByLabel(garage+' confidence',{exact:true}).selectOption('measured')
  await conditions.getByRole('button',{name:'Save existing conditions'}).click()
  await page.reload()
  await expect(checks).toContainText('The measured garage has 180 ft²')
  const history = page.getByRole('region',{name:'Project history'})
  await history.getByText(/Revision 4/).click()
  const change = history.getByRole('row',{name:/Garage net usable area.*evidence/})
  await expect(change).toContainText(/Owner report.*Reported/)
  await expect(change).toContainText(/Site measurement.*Measured/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

for (const [option,route,expected] of [
  ['addition','prj','Small Residential Project Application'],
  ['conversion','concurrent','Confirm a combined plan set'],
]) {
  test('owner permit checklist follows the saved '+option+' through export and revision',async ({page,context})=>{
    await openSurveyBrief(page)
    await expect(brief(page)).toContainText('Parcel evidence saved')
    await page.clock.setFixedTime(new Date('2026-12-31T12:00:00Z'))
    const plan = page.getByRole('region',{name:'Permit preparation'})
    await expect(plan).toHaveCount(0)
    const comparison = page.getByRole('region',{name:'Option comparison'})
    await comparison.getByLabel('Option to investigate').selectOption(option)
    await comparison.getByLabel('Reason for this choice').fill('PRIVATE REASON')
    await comparison.getByRole('button',{name:'Save comparison'}).click()
    await expect(plan).toContainText('9999 / 001')
    await expect(plan).toContainText('Resolve with Planning')
    await plan.getByText('Prepare a question for the Planning Counter').click()
    await expect(plan.getByLabel('Inquiry for review')).toHaveValue(/9999 \/ 001/)
    await expect(plan.getByLabel('Inquiry for review')).not.toHaveValue(/PRIVATE/)
    await context.grantPermissions(['clipboard-write','clipboard-read'])
    await plan.getByRole('button',{name:'Copy inquiry'}).press('Enter')
    await expect(plan).toContainText('Copied.')
    expect(await page.evaluate(()=>navigator.clipboard.readText())).toContain('9999 / 001')
    await plan.getByLabel('Route reported by Planning').selectOption(route)
    await plan.getByLabel('Planning response date').fill('2027-01-01')
    const save = plan.getByRole('button',{name:'Save permit checklist'})
    await save.click()
    await expect(brief(page)).toContainText('Unsaved. Record a valid Planning response date')
    await plan.getByLabel('Planning response date').fill('2026-12-30')
    await plan.getByRole('checkbox',{name:/Architect · (Draw|Document)/}).check()
    await save.click()
    await expect(plan).toContainText(expected)
    await page.reload()
    await expect(plan.getByRole('checkbox',{name:/Architect · (Draw|Document)/})).toBeChecked()
    await expect(plan).toContainText(/1 of \d gathered/)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
    const [download] = await Promise.all([page.waitForEvent('download'),page.getByText('Download review packet').click()])
    const offline = await context.newPage()
    await offline.route('**/*',r=>r.abort())
    await offline.setContent(await require('node:fs/promises').readFile(await download.path(),'utf8'))
    await expect(offline.locator('body')).toContainText(expected)
    await expect(offline.locator('body')).toContainText('Gathered · Architect')
    await expect(offline.locator('body')).not.toContainText('PRIVATE REASON')
    if (option === 'conversion') await expect(plan).not.toContainText('Small Residential Project Application')
    await brief(page).getByLabel('Extra usable area (ft²)').fill('250')
    await brief(page).getByRole('button',{name:'Save brief',exact:true}).click()
    await expect(plan).toHaveCount(0)
    await expect(page.getByRole('region',{name:'Project history'})).toContainText('2026-12-30 · 1 gathered')
  })
}

const filing = {
  permit_number:'F100',record_id:'R12',block:'9999',lot:'001',status:'complete',data_as_of:'2026-12-12T08:30:00',
  existing_use:'dwelling',proposed_use:'office',permit_type_definition:'alterations',description:'PRIVATE DESCRIPTION',
}

async function openInbox(page,option="conversion",heightPublication) {
  await openSurveyBrief(page,{heightPublication})
  await expect(brief(page)).toContainText('Parcel evidence saved')
  const comparison = page.getByRole('region',{name:'Option comparison'})
  await comparison.getByLabel('Option to investigate').selectOption(option)
  await comparison.getByLabel('Reason for this choice').fill('PRIVATE REASON')
  await comparison.getByText('Save comparison').click()
  return page.getByRole('region',{name:'Permit records'})
}

test('permit inbox preserves an explicit lead through reload and offline export then reopens changed evidence',async ({page,context})=>{
  let row = filing
  await page.route('**/api/filings?**',route=>route.fulfill({json:[row,row]}))
  const inbox = await openInbox(page)
  await inbox.getByText('Find permit records').click()
  await expect(inbox.getByText(/Permit F100/)).toHaveCount(1)
  await inbox.getByLabel('Relevance of record R12').selectOption('conflict')
  await inbox.getByText('Attach record R12').press('Enter')
  await expect(inbox.getByText('Attached',{exact:true})).toBeVisible()
  await page.reload()
  await page.getByText('Prepare a question for the Planning Counter').click()
  const inquiry = page.getByLabel('Inquiry for review')
  await expect(inquiry).toHaveValue(/Record R12 proposes a different use/)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  const [file] = await Promise.all([page.waitForEvent('download'),page.getByText('Download review packet').click()])
  const offline = await context.newPage()
  await offline.route('**/*',route=>route.abort())
  await offline.setContent(await require('node:fs/promises').readFile(await file.path(),'utf8'))
  const body = offline.locator('body')
  await expect(body).toContainText('Permit F100 · Record R12')
  await expect(body).toContainText('Source updated 2026-12-12')
  await expect(body).toContainText('Resolve conflicting records')
  await expect(body).not.toContainText('PRIVATE')
  row = {...filing,status:'withdrawn'}
  await inbox.getByText('Refresh permit records').click()
  await expect(inbox).toContainText('withdrawn')
  await expect(inquiry).not.toHaveValue(/Record R12/)
  await expect(page.getByRole('region',{name:'Project history'})).toContainText('Earlier permit attachments')
})

test('permit inbox separates no rows, failed service, wrong parcel and conflicting record versions',async ({page})=>{
  const replies = [[],null,[{...filing,lot:'003'}],[filing,{...filing,status:'suspended'}]]
  await page.route('**/api/filings?**',route=>{
    const json = replies.shift()
    return json ? route.fulfill({json}) : route.fulfill({status:503})
  })
  const inbox = await openInbox(page)
  for (const message of ['No matching rows','Search unavailable','ambiguous','ambiguous']) {
    const request = page.waitForResponse(/api\/filings/)
    await inbox.getByRole('button',{name:/permit records/}).click()
    await request
    await expect(inbox).toContainText(message)
    await expect(inbox.getByRole('combobox')).toHaveCount(0)
  }
  await inbox.getByText('Prepare a question for DBI Records').click()
  await expect(inbox.getByLabel('Records question')).toHaveValue(/9999 \/ 001/)
  await expect(inbox.getByLabel('Records question')).not.toHaveValue(/R12/)
})

test('permit inbox ignores superseded requests and drops leads after a changed brief',async ({page})=>{
  let first = true
  let release
  const pending = new Promise(resolve=>{release = resolve})
  await page.route('**/api/filings?**',async route=>{
    if (first) {
      first = false
      await pending
      return route.fulfill({json:[{...filing,record_id:'OLD'}]})
    }
    return route.fulfill({json:[filing]})
  })
  const inbox = await openInbox(page)
  const find = inbox.getByText('Find permit records')
  await find.click()
  await expect.poll(()=>first).toBe(false)
  await find.click()
  await expect(inbox).toContainText('Record R12')
  release()
  await inbox.getByLabel('Relevance of record R12').selectOption('work')
  await inbox.getByText('Attach record R12').click()
  await expect(inbox).not.toContainText('OLD')
  await expect(inbox).toContainText('Attached')
  await brief(page).getByLabel('Extra usable area (ft²)').fill('180')
  await brief(page).getByRole('button',{name:'Save brief',exact:true}).click()
  await expect(inbox).toHaveCount(0)
  await expect(page.getByRole('region',{name:'Project history'})).toContainText('Record R12')
})

test('downloaded packet needs recheck after guidance and evidence age, preserving its original download',async ({page})=>{
  await openInbox(page)
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00Z'))
  const download = page.getByText('Download review packet')
  await Promise.all([page.waitForEvent('download'),download.click()])
  const history = page.getByRole('region',{name:'Project history'})
  await expect(history).toContainText('Downloaded packet')
  await page.clock.setFixedTime(new Date('2027-08-01T12:00:00Z'))
  await page.reload()
  await expect(page.getByRole('region',{name:'Permit preparation'})).toContainText('Recheck the linked City guidance')
  await expect(history).toContainText('Recheck needed')
  await expect(history).toContainText('Packet downloaded 2026-12-31')
  await Promise.all([page.waitForEvent('download'),download.click()])
  await expect(history).toContainText('Downloaded packet')
  await expect(history).toContainText('Packet downloaded 2027-08-01')
})

test('permit inbox withholds out-of-order events until DBI can confirm the dates',async ({page})=>{
  let row = {...filing,filed_date:'2026-04-02T00:00:00.000',issued_date:'2026-03-01'}
  await page.route('**/api/filings?**',route=>route.fulfill({json:[row]}))
  const inbox = await openInbox(page)
  await inbox.getByText('Find permit records').click()
  await expect(inbox).toContainText('Filing, issuance or completion dates are out of order')
  await expect(inbox.getByRole('combobox')).toHaveCount(0)
  await inbox.getByText('Prepare a question for DBI Records').click()
  await expect(inbox.getByLabel('Records question')).toHaveValue(/Confirm the event dates with DBI/)
  const [file] = await Promise.all([page.waitForEvent('download'),page.getByText('Download review packet').click()])
  const html = await require('node:fs/promises').readFile(await file.path(),'utf8')
  expect(html).toContain('Confirm the event dates with DBI')
  expect(html).not.toContain('F100')
  row = {...row,issued_date:'2026-04-02'}
  await inbox.getByText('Refresh permit records').click()
  await inbox.getByLabel('Relevance of record R12').selectOption('work')
  await inbox.getByText('Attach record R12').click()
  await expect(inbox).toContainText('Reported completion unknown')
  await expect(inbox).toContainText('Attached')
})

for (const [option,topic,summary,threshold] of [
  ['conversion','headroom','Confirm parking changes and provide a headroom section'],
  ['addition','rear yard','Ask about construction noise near the rear yard'],
  ['conversion','Has the height and bulk districts changed','Confirm the current height map','2027-06-17T00:00:00.000Z'],
]) {
  test('owner response stays open after gathering documents for '+option+(threshold ? ' after the source age threshold' : ''),async ({page})=>{
    let publication = '2026-12-19T00:00:00.000Z'
    await openInbox(page,option,()=>publication)
    const plan = page.getByRole('region',{name:'Permit preparation'})
    if (threshold) {
      for (const instant of ['2027-06-16T23:59:59.999Z',threshold]) {
        await page.clock.setFixedTime(new Date(instant))
        await page.reload()
        await expect(plan).not.toContainText(topic)
      }
      await page.clock.setFixedTime(new Date('2027-06-17T15:00:00.000Z'))
      await page.reload()
      await expect(plan).toContainText(topic)
    }
    const date = threshold ? threshold.slice(0,10) : '2026-12-15'
    await plan.getByText('Record an agency response').press('Enter')
    const question = plan.getByLabel('Question or material')
    await question.selectOption({label:await question.locator('option').filter({hasText:topic}).first().innerText()})
    await plan.getByRole('combobox',{name:'Agency',exact:true}).selectOption('DBI')
    await plan.getByLabel('Contact channel').selectOption('Phone')
    await plan.getByLabel('Date of reply').fill(date)
    await plan.getByLabel('Private response note').fill('PRIVATE conversation')
    await plan.getByLabel('Include a separate summary').check()
    await plan.getByLabel('Summary for the packet').fill(summary)
    await plan.getByText('Save response').press('Enter')
    await expect(plan).toContainText(summary)
    for (const box of await plan.locator('input[name="gathered"]').all()) await box.check()
    await plan.getByText('Save permit checklist').click()
    await expect(plan).toContainText('3 of 3 gathered')
    await page.reload()
    await expect(plan).toContainText('DBI · Phone · '+date+' · Follow-up needed')
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
    const [file] = await Promise.all([page.waitForEvent('download'),page.getByText('Download review packet').click()])
    const html = await require('node:fs/promises').readFile(await file.path(),'utf8')
    expect(html).toContain(summary)
    expect(html).toContain('DBI · Phone · '+date+' · Follow-up needed')
    expect(html).not.toContain('PRIVATE')
    if (threshold) {
      const evidence = page.getByRole('region',{name:'Project evidence'})
      await evidence.getByText(/Review sources and dispositions/).click()
      const history = page.getByRole('region',{name:'Project history'})
      for (const sourceDate of ['2026-12-19T01:00:00.000Z',publication]) {
        publication = sourceDate
        await evidence.getByRole('button',{name:'Refresh city evidence'}).click()
        await expect(evidence).toContainText(sourceDate)
        await expect(plan).not.toContainText(summary)
        await expect(history).toContainText('Recheck needed for packet')
      }
      await page.reload()
      await expect(plan).not.toContainText(summary)
      const [updated] = await Promise.all([page.waitForEvent('download'),page.getByText('Download review packet').click()])
      expect(await require('node:fs/promises').readFile(await updated.path(),'utf8')).not.toContain(summary)
    }
    await brief(page).getByLabel('Extra usable area (ft²)').fill('180')
    await brief(page).getByRole('button',{name:'Save brief',exact:true}).click()
    await expect(plan).toHaveCount(0)
    await expect(page.getByRole('region',{name:'Project history'})).toContainText('PRIVATE conversation')
  })
}
