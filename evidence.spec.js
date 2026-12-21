const {test, expect} = require('@playwright/test')

const origin = process.env.PERMIT_EVIDENCE_ORIGIN || 'http://localhost:3200'
test.use({
  channel:'chrome', viewport:{width:320,height:800},
  launchOptions:process.env.PERMIT_EVIDENCE_CHROMIUM ? {executablePath:process.env.PERMIT_EVIDENCE_CHROMIUM} : {}
})

async function useFixtures(page, options = {}) {
  const {fixtureEvidence, addresses} = await import('./fixtures/parcel-evidence/load.mjs')
  const attempted = []
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin || /\/api\/(president|suggestions)$/.test(url.pathname)) {
      attempted.push(url.href)
      return route.abort()
    }
    if (url.pathname === '/api/evidence') {
      const parcelId = addresses[url.searchParams.get('address')]
      if (!parcelId) return route.fulfill({status:400})
      return route.fulfill({json:await fixtureEvidence(parcelId,options)})
    }
    return route.continue()
  })
  await page.goto(origin+'/evidence')
  return attempted
}

async function select(page, address, parcelId) {
  const input = page.getByLabel('San Francisco address')
  await input.fill(address)
  await input.press('Enter')
  await page.getByRole('button', {name:address+' · '+parcelId}).press('Enter')
  const review = page.getByRole('region', {name:'Evidence review',exact:true})
  await expect(review.getByRole('heading', {name:address+' · '+parcelId})).toBeVisible()
  return review
}

test('public polygons show open checks from address selection through evidence review', async ({page}) => {
  const attempted = await useFixtures(page)
  const first = await select(page, '514 Goettingen St', '6052001B')
  const special = first.getByRole('region', {name:'Mapped special-use districts'})
  await expect(special).toContainText('Review required')
  await expect(special).toContainText('Priority Equity Geographies SUD')
  await expect(special).toContainText('Within 1/4 Mile of an Existing Fringe Financial Service')
  await expect(special).toContainText('Mapped intersections can touch an edge')
  await expect(special.getByRole('link', {name:/Zoning Map – Special Use/})).toHaveAttribute('href','https://data.sf.gov/d/rxfc-8aap')
  await expect(first.getByRole('region', {name:'Parcel record'})).toContainText('Preliminary evidence')

  const second = await select(page, '315 Edna St', '3141007')
  await expect(second.getByRole('region', {name:'Mapped height and bulk districts'})).toContainText('40//40-R-4')
  await expect(second.getByRole('region', {name:'Mapped height and bulk districts'})).toContainText('Review required')
  await expect(second).toContainText('Family and Senior Housing Opportunity SUD')

  for (const [address, parcelId, zone] of [['425 Brannan St','3787033','CMUO'],['400 Van Ness Ave','0787001','P']]) {
    const review = await select(page,address,parcelId)
    await expect(review).toContainText('Outside the residential pilot')
    await expect(review.getByRole('region', {name:'Mapped zoning districts'})).toContainText('Records returned · '+zone)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(attempted).toEqual([])
})

for (const [variant, section, expected, gated] of [
  ['mismatch','Mapped zoning districts','The parcel record says RH-2',true],
  ['centroid','Mapped zoning districts','used only the centroid',true],
  ['stale','Mapped height and bulk districts','180-day review threshold',true],
  ['timeout','Mapped special-use districts','The request timed out',true],
  ['zero','Mapped special-use districts','Query returned zero matches',false]
]) {
  test(variant+' displays the result and keeps the correct guard', async ({page}) => {
    const attempted = await useFixtures(page,{variant})
    const review = await select(page,'514 Goettingen St','6052001B')
    const finding = review.getByRole('region', {name:section})
    await expect(finding).toContainText(expected)
    await expect(finding).toContainText(gated ? 'Review required' : 'Preliminary evidence')
    expect(attempted).toEqual([])
  })
}

test('synthetic archive reference stays open and overlay review records its rationale', async ({page}) => {
  await useFixtures(page,{rule:{
    url:'https://sfplanning.org/zoning',datasetOrSection:'Synthetic archive test',
    sourceDate:'2026-01-01',sourceDateBasis:'document date',retrievedAt:null,
    scope:'proposed work',status:'archive',values:['Synthetic section']
  }})
  const review = await select(page,'514 Goettingen St','6052001B')
  await expect(review.getByRole('region', {name:'Controlling rule'})).toContainText('available reference is from an archive')
  const overlay = review.getByRole('region', {name:'Mapped special-use districts'})
  await overlay.getByText('Record review for this session').click()
  await overlay.getByLabel('Disposition').selectOption('reviewed')
  await overlay.getByLabel('Reviewer role').fill('Project architect')
  await overlay.getByLabel('Rationale and supporting provision').fill('Synthetic project scope reviewed.')
  await overlay.getByLabel('Expires').fill(new Date(Date.now()+7*86400000).toISOString().slice(0,10))
  await overlay.getByRole('button', {name:'Record review',exact:true}).click()
  await expect(overlay).toContainText('Professionally reviewed')
  await expect(overlay).toContainText('Synthetic project scope reviewed.')
  await expect(review.getByRole('region', {name:'Controlling rule'})).toContainText('Review required')
})

test('server rejects invalid place and address identifier pairs before lookup', async ({request}) => {
  for (const [address,id] of [['400 Van Ness Ave, Oakland','454341'],['514 Goettingen St','454341']]) {
    const result = await request.get(origin+'/api/evidence',{params:{address,id}})
    expect(result.status()).toBe(400)
  }
})

test('a changed controlling rule shows earlier evidence and keeps only dependent checks open', async ({page}) => {
  const {fixtureEvidence} = await import('./fixtures/parcel-evidence/load.mjs')
  const original = {
    url:'https://sfplanning.org/zoning', datasetOrSection:'Synthetic controlling provision',
    sourceDate:'2026-01-01',sourceDateBasis:'document date',retrievedAt:'2026-01-02T00:00:00Z',
    scope:'proposed work',status:'matched',values:['Original synthetic rule'],
    effectiveVersion:{version:'First edition',effectiveDate:'2026-01-01'}
  }
  const prior = await fixtureEvidence('6052001B', {rule:original})
  await useFixtures(page,{
    revision:'fixture-2', prior,
    rule:{...original, values:['Revised synthetic rule'],
      effectiveVersion:{version:'Second edition',effectiveDate:'2026-12-20'}}
  })
  const review = await select(page,'514 Goettingen St','6052001B')
  const rule = review.getByRole('region', {name:'Controlling rule'})
  await expect(rule).toContainText('Review required')
  await expect(review).toContainText('Rule version changed from First edition to Second edition')
  await rule.getByText('Prior controlling rule · revision fixture-1').click()
  await expect(rule.getByText(/Records returned · Original synthetic rule/)).toBeVisible()
  await expect(review.getByRole('region',{name:'Mapped height and bulk districts'})).toContainText('Preliminary evidence')
})
