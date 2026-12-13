import test from 'node:test'
import assert from 'node:assert/strict'
import { POST } from './app/api/research/route.js'

test('Vercel can prepare and check a parcel without local CLI access or model execution',async ()=>{
  process.env.VERCEL = '1'
  process.env.PERMIT_LOCAL_BOARD = '1'
  const host = 'permit-claus.vercel.app'
  const origin = 'https://'+host
  const send = (action, extra={}, from=origin) => POST(new Request(origin+'/api/research',{
    method:'POST',headers:{host,origin:from,'content-type':'application/json'},
    body:JSON.stringify({action,address:'425 Brannan St',id:'366575',...extra})
  }))
  assert.equal((await send('prepare',{},'https://example.com')).status,403)
  assert.equal((await send('run')).status,403)
  const response = await send('prepare')
  assert.equal(response.status,200)
  const {board,facts} = await response.json()
  assert.equal(board.state,'offline')
  assert.equal(facts.parcel,'3787033')
  assert.equal((await send('prepare',{address:'425 Brannan St, Oakland'})).status,400)
  const review = {...facts,next:'survey',question:'What is the surveyed frontage?'}
  assert.equal((await send('check',{review})).status,200)
  assert.equal((await send('check',{review:{...review,parcel:'123'}})).status,400)
})
