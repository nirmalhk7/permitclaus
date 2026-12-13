import test from 'node:test'
import assert from 'node:assert/strict'
import { prepare, verify, checkThread } from './research.mjs'

const url = 'http://127.0.0.1:3200/?address=400+Van+Ness+Ave&id=454341&view=streets'

test('City Hall handoff binds the Board draft and Droid review to the same public record',async () => {
  const {task, prompt, facts} = await prepare(url)
  assert.match(task,/400 Van Ness Ave/)
  assert.match(task,/0787001/)
  assert.match(prompt,/acdm-wktn/)
  assert.deepEqual(facts.boundsFeet,[365,540])
  assert.equal(facts.zoningCode,'P')
  assert.ok(facts.asOf)
  checkThread({text:task},task)
  assert.throws(()=>checkThread({text:'Other parcel'},task))
  const review = {...facts, next:'survey', question:'Can a surveyor confirm frontage?'}
  assert.match(verify(facts,review),/frontage/)
  for (const changed of [{parcel:'123'}, {boundsFeet:[365,541]}, {asOf:null}, {next:'approved'}, {question:''}]) {
    assert.throws(()=>verify(facts,{...review,...changed}))
  }
})

test('no handoff for an outside address, mismatched ID or missing parcel',async () => {
  for (const link of [url.replace('Ave','Ave,+Oakland'),url.replace('454341','1'),url.replace('400+Van+Ness+Ave&id=454341','41+Tacoma+St')]) {
    await assert.rejects(prepare(link),/exact SF address|parcel ID/)
  }
})

test('Factory execution requires explicit credit confirmation and a custom model', async () => {
  const {droidArgs} = await import('./research.mjs')
  assert.equal(typeof droidArgs,'function')
  assert.throws(()=>droidArgs('custom:example',false,'prompt'),/credit/)
  assert.throws(()=>droidArgs('default',true,'prompt'),/custom/)
  assert.deepEqual(droidArgs('custom:example',true,'prompt'),
    ['exec','--model','custom:example','--no-cloud-sync','--no-telemetry','--require-folder-trust','prompt'])
})
