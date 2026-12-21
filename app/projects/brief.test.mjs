import assert from 'node:assert/strict'
import test from 'node:test'
import { createBrief, parcelIdentity, projectScope, saveBrief } from './brief.mjs'

const place = {address:'100 2nd Ave', eas_baseid:'301024', parcel_number:'1361038'}
const lot = {blklot:'1361038', block_num:'1361', lot_num:'038', zoning_code:'RH-1', shape:{type:'Polygon', coordinates:[[[0,0],[1,0],[1,1],[0,0]]]}}
const goal = { existingUse:'home', intendedUse:'same', area:'200', priority:'parking' }

test('a point-only or mismatched record cannot become a verified residential parcel', () => {
  assert.equal(parcelIdentity(place, {...lot, blklot:'9999999'}).verified, false)
  assert.equal(projectScope(parcelIdentity(place, {...lot, shape:null}), goal), 'geometry')
  assert.equal(projectScope(parcelIdentity(place, {...lot, zoning_code:'P'}), goal), 'outside')
  assert.equal(projectScope(parcelIdentity(place, lot), {...goal, intendedUse:'additional'}), 'planning')
})

test('saves immutable parcel identity and rejects invalid or stale input', () => {
  const parcel = parcelIdentity(place, lot)
  const empty = {projects:[], active:null}
  const draft = createBrief(parcel)
  const saved = saveBrief(empty, draft, goal)
  assert.equal(saved.projects[0].goal.area, 200)
  assert.equal(saved.projects[0].revision, 1)
  assert.throws(() => saveBrief(saved, draft, goal), /changed/)
  for (const area of ['0', '-5', 'Infinity', '1e999', '0xff']) {
    assert.throws(() => saveBrief(empty, draft, {...goal, area}), /positive/)
  }
})

test('resaving unchanged intake does not reopen the project revision', () => {
  const started = saveBrief({projects:[],active:null},createBrief(parcelIdentity(place,lot)),goal)
  const saved = started.projects[0]
  assert.equal(saveBrief(started,saved,goal).projects[0].revision, saved.revision)
})
