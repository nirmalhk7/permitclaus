const { expect, test } = require('@playwright/test')

const origin = process.env.PERMIT_TEST_ORIGIN || 'http://127.0.0.1:3200'

test.use({ launchOptions: { executablePath: process.env.PERMIT_CHROMIUM } })

test('compares the original footprint with exact-fit and one-inch alternatives', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(origin + '/rear-yard/example')
  const original = page.getByRole('region', { name: 'Original proposal' })
  const alternative = page.getByRole('region', { name: 'Depth alternative' })
  const map = page.getByRole('img', { name: 'Reviewed rear-yard plan' })
  await expect(original).toContainText('120 in available')
  await expect(original).toContainText('24 in of overlap')
  await expect(original).toContainText('144 in requested')
  await expect(original).toContainText('96 sq ft footprint')
  await expect(map.locator('[data-layer="original-overlap"]')).toHaveAttribute('height', '24')
  await expect(page.getByRole('link', { name: 'SF Planning zoning reference' })).toHaveAttribute('href', 'https://sfplanning.org/zoning')
  await expect(page.getByText(/Next reviewer Project architect/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

  const depth = page.getByRole('spinbutton', { name: 'Alternative depth (inches)' })
  await depth.fill('120')
  await depth.press('Enter')
  await expect(alternative).toContainText('Depth condition met only')
  await expect(map.locator('[data-layer="alternative-overlap"]')).toHaveCount(0)
  await expect(original).toContainText('24 in of overlap')

  await depth.fill('121')
  await depth.press('Enter')
  await expect(alternative).toContainText('1 in of overlap')
  await expect(map.locator('[data-layer="alternative-overlap"]')).toHaveAttribute('height', '1')
  await expect(map.locator('[data-layer="original-overlap"]')).toHaveAttribute('height', '24')

  await depth.fill('600')
  await depth.press('Enter')
  await expect(alternative).toContainText('The extension extends outside the measured parcel.')
  await expect(map.locator('[data-layer="alternative"]')).toHaveCount(0)
})

test('withholds the map when overlay review remains open', async ({ page }) => {
  await page.goto(origin + '/rear-yard/example?case=overlay')
  await expect(page.getByText(/3141007/)).toBeVisible()
  await expect(page.getByText(/Resolve the zoning and overlay evidence/)).toBeVisible()
  await expect(page.getByRole('img', { name: 'Reviewed rear-yard plan' })).toHaveCount(0)
  await expect(page.getByRole('spinbutton')).toHaveCount(0)
})

test('a delayed check cannot confirm the design after the timeout', async ({ page }) => {
  let releaseCheck
  const held = new Promise(resolve => { releaseCheck = resolve })
  await page.route('**/rear-yard/example', async route => {
    if (route.request().method() === 'POST') await held
    await route.continue()
  })
  await page.goto(origin + '/rear-yard/example')
  const original = page.getByRole('region', { name: 'Original proposal' })
  try {
    await expect(original).toContainText('Checking depth arithmetic')
    await expect(original).toContainText('Professional review required', { timeout: 8000 })
  } finally {
    releaseCheck()
  }
  await page.waitForResponse(response => response.request().method() === 'POST')
  await expect(original).toContainText('Professional review required')
  await expect(page.locator('[data-layer="original-overlap"]')).toHaveCount(0)
})

test('a mismatching checker response requires professional review', async ({ page }) => {
  let changed = false
  await page.route('**/rear-yard/example', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    const response = await route.fetch()
    const body = await response.text()
    const mismatch = body.replace('"overlapIn":24', '"overlapIn":25')
    changed = mismatch !== body
    await route.fulfill({ response, body: mismatch })
  })
  await page.goto(origin + '/rear-yard/example')
  await expect(page.getByRole('region', { name: 'Original proposal' })).toContainText('Professional review required')
  expect(changed).toBe(true)
  await expect(page.locator('[data-layer="original-overlap"]')).toHaveCount(0)
})

test('agrees with independently enumerated depth and geometry boundaries', async () => {
  const { assessRearYard, compareVerification } = await import('./app/rear-yard/geometry.mjs')
  const { independentlyCheckDepth } = await import('./app/rear-yard/arithmetic.mjs')
  const { measuredExample } = await import('./app/rear-yard/fixtures.mjs')
  for (const [depthIn, overlapIn] of [[119, 0], [120, 0], [121, 1], [144, 24], [420, 300]]) {
    const result = assessRearYard(measuredExample, { ...measuredExample.original, depthIn })
    expect(result.status).toBe('ready')
    expect(result.availableIn).toBe(120)
    expect(result.overlapIn).toBe(overlapIn)
    expect(result.overlap?.maxY - result.overlap?.minY || 0).toBe(overlapIn)
    const proof = independentlyCheckDepth(result.request)
    expect(compareVerification(result, proof)).toBeTruthy()
    expect(compareVerification(result, { ...proof, binding: proof.binding + 'stale' })).toBeNull()
    expect(compareVerification(result, { ...proof, overlapIn: overlapIn + 1 })).toBeNull()
  }
  const result = assessRearYard(measuredExample, measuredExample.original)
  const proof = independentlyCheckDepth(result.request)
  for (const change of [
    { parcelId: 'synthetic-other' },
    { evidenceRevision: 'new-evidence' },
    { rule: { ...measuredExample.rule, version: 'new-rule' } },
    { overlays: { ...measuredExample.overlays, evidenceRef: 'new-disposition' } }
  ]) {
    const changed = assessRearYard({ ...measuredExample, ...change }, measuredExample.original)
    expect(compareVerification(changed, proof)).toBeNull()
  }
  for (const change of [{ revision: 'new-proposal' }, { widthIn: 97 }, { leftIn: 61 }, { depthIn: 120 }]) {
    const changed = assessRearYard(measuredExample, { ...measuredExample.original, ...change })
    expect(compareVerification(changed, proof)).toBeNull()
  }
  const zeroClearance = assessRearYard({
    ...measuredExample, rule: { ...measuredExample.rule, requiredYardIn: 420 }
  }, measuredExample.original)
  expect(zeroClearance).toMatchObject({ status: 'ready', availableIn: 0, overlapIn: 144, remainingStrip: null })
  expect(compareVerification(zeroClearance, independentlyCheckDepth(zeroClearance.request))).toBe('overlap')
  const outside = assessRearYard(measuredExample, { ...measuredExample.original, depthIn: 421 })
  expect(outside.status).toBe('invalid-proposal')
  const otherStructures = [{ minX: 60, maxX: 156, minY: 901, maxY: 920 }]
  const site = { ...measuredExample.site, otherStructures }
  expect(assessRearYard({ ...measuredExample, site }, { ...measuredExample.original, depthIn: 120 }).status).toBe('ready')
  expect(assessRearYard({ ...measuredExample, site }, { ...measuredExample.original, depthIn: 121 }).status).toBe('invalid-proposal')

  for (const patch of [
    { geometryKind: 'point' },
    { lotType: 'corner' },
    { orientation: null },
    { structuresVerified: false },
    { parcelRingIn: [[0,0], [300,0], [200,1200], [0,1200]] },
    { parcelRingIn: [[0,0], [300,1200], [300,0], [0,1200]] }
  ]) {
    expect(assessRearYard({ ...measuredExample, site: { ...measuredExample.site, ...patch } }, measuredExample.original))
      .toMatchObject({ status: 'withheld' })
  }
  for (const patch of [
    { zones: ['RH-1', 'RH-2'] },
    { rule: { ...measuredExample.rule, effectiveDate: '' } },
    { rule: { ...measuredExample.rule, sourceUrl: 'javascript:alert(1)' } },
    { overlays: { status: 'unresolved' } }
  ]) {
    expect(assessRearYard({ ...measuredExample, ...patch }, measuredExample.original))
      .toMatchObject({ status: 'withheld' })
  }
})
