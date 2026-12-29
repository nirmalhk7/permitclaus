import { expect, test } from '@playwright/test'

const local = 'http://127.0.0.1:3200'
const canonical = 'https://permitclaus.nirmalhk7.com'

test('public pages publish canonical metadata and link to the parcel guide', async ({ request }) => {
  for (const path of ['/', '/guide']) {
    const response = await request.get(local + path)
    expect(response.status()).toBe(200)
    expect(response.headers()['x-robots-tag']).toBeUndefined()
    const html = await response.text()
    expect(html).toContain('<link rel="canonical" href="' + canonical + path + '"')
    expect(html).toContain('property="og:url" content="' + canonical + path + '"')
    expect(html).toContain(path === '/' ? 'href="/guide"' : 'href="/"')
  }
  const robots = await request.get(local + '/robots.txt')
  expect(await robots.text()).toContain('Sitemap: ' + canonical + '/sitemap.xml')
  const sitemap = await request.get(local + '/sitemap.xml')
  expect((await sitemap.text()).match(/<loc>([^<]+)<\/loc>/g)).toEqual([
    '<loc>' + canonical + '/</loc>',
    '<loc>' + canonical + '/guide</loc>'
  ])
})

test('parcel-specific URLs and tools stay out of search while the landing page can be indexed', async ({ request }) => {
  for (const path of ['/?address=400+Van+Ness+Ave&id=454341&view=3d', '/?id=454341', '/?view=streets', '/api/search?q=']) {
    const response = await request.get(local + path)
    expect(response.headers()['x-robots-tag']).toBe('noindex')
  }
  for (const path of ['/evidence', '/rear-yard/example?case=overlay']) {
    const response = await request.get(local + path)
    expect(response.status()).toBe(200)
    expect(await response.text()).toMatch(/<meta name="robots" content="noindex(?:, [^"]+)?"/)
  }
  const campaign = await request.get(local + '/?utm_source=example')
  expect(campaign.headers()['x-robots-tag']).toBeUndefined()
  expect(await campaign.text()).toContain('<link rel="canonical" href="' + canonical + '/"')
})
