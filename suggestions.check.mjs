import assert from 'node:assert/strict'
import test from 'node:test'
import { POST } from './app/api/suggestions/route.js'

function suggest(address = '425 Brannan St', id = '366575', origin = 'http://localhost:3200') {
  return POST(new Request('http://localhost:3200/api/suggestions', {
    method: 'POST',
    headers: { host: 'localhost:3200', origin, 'content-type': 'application/json' },
    body: JSON.stringify({ address, id }),
  }))
}

const gateway = 'https://ai-gateway.vercel.sh/v1/chat/completions'
const questions = ['What does CMUO zoning allow?', 'What should I measure?', 'How do I estimate permit fees?']
process.env.AI_GATEWAY_API_KEY = 'test-gateway-key'
process.env.PERMIT_SUGGESTIONS_GATEWAY = 'yes'
delete process.env.PERMIT_WORKSHOP_SECRET
delete process.env.VERCEL

test('parcel prompts use one DeepSeek request without the Factory worker or a Workshop secret', async t => {
  const modelRequests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).startsWith('https://data.sf.gov/')) {
      return Response.json([{ zoning_code: 'CMUO' }])
    }
    assert.equal(String(url), gateway)
    const request = JSON.parse(options.body)
    modelRequests.push(request)
    assert.equal(options.headers.authorization, 'Bearer test-gateway-key')
    // DeepSeek can spend most of a short output budget on reasoning.
    if(request.max_tokens < 512){
      return Response.json({choices:[{finish_reason:'length',message:{content:'{"questions":["What does CMUO zoning allow?"'}}]})
    }
    return Response.json({ choices: [{ message: { content: JSON.stringify({ questions }) } }] })
  })

  const response = await suggest()
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { questions })
  assert.equal(modelRequests.length, 1)
  assert.equal(modelRequests[0].model, 'deepseek/deepseek-v4-flash')
  assert.equal(modelRequests[0].tools, undefined)
  assert.match(modelRequests[0].messages.at(-1).content, /CMUO/)
})

test('invalid or unavailable generated prompts return no chips and do not retry the model', async t => {
  for (const result of [new Response(null, { status: 429 }),
    Response.json({ choices: [{ message: { content: JSON.stringify({ questions: [questions[0], ...questions.slice(0, 2)] }) } }] })]) {
    let calls = 0
    const fetch = t.mock.method(globalThis, 'fetch', async url => {
      if (String(url).startsWith('https://data.sf.gov/')) return Response.json([])
      assert.equal(String(url), gateway)
      calls++
      return result
    })
    const response = await suggest()
    assert.equal(response.status, 503)
    assert.equal((await response.json()).questions, undefined)
    assert.equal(calls, 1)
    fetch.mock.restore()
  }
})

test('out-of-city or mismatched addresses and cross-origin requests do not reach the model', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected outbound request') })
  assert.equal((await suggest('400 Van Ness Ave, Oakland', '454341')).status, 400)
  assert.equal((await suggest('425 Brannan St', '454341')).status, 400)
  assert.equal((await suggest('425 Brannan St', '366575', 'https://example.test')).status, 403)
  assert.equal(fetch.mock.callCount(), 0)
})

test('the production custom domain can generate suggestions without opening other hosted origins', async t => {
  process.env.VERCEL = '1'
  t.after(() => { delete process.env.VERCEL })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).startsWith('https://data.sf.gov/')) return Response.json([])
    assert.equal(String(url), gateway)
    calls++
    return Response.json({ choices: [{ message: { content: JSON.stringify({ questions }) } }] })
  })
  const host = 'permitclaus.nirmalhk7.com'
  function hosted(origin, requestHost = host) {
    return POST(new Request(`https://${requestHost}/api/suggestions`, {
      method: 'POST',
      headers: { host: requestHost, origin, 'content-type': 'application/json' },
      body: JSON.stringify({ address: '425 Brannan St', id: '366575' }),
    }))
  }
  assert.equal((await hosted('https://example.test')).status, 403)
  assert.equal((await hosted('https://example.test', 'example.test')).status, 403)
  const response = await hosted(`https://${host}`)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { questions })
  const projectAlias = 'permit-claus.vercel.app'
  const aliasResponse = await hosted(`https://${projectAlias}`, projectAlias)
  assert.equal(aliasResponse.status, 200)
  assert.deepEqual(await aliasResponse.json(), { questions })
  assert.equal(calls, 2)
})
