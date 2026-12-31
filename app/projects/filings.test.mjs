import test from 'node:test'
import assert from 'node:assert/strict'
import { readFilings } from '../api/filings/load.mjs'
import { attachFiling, saveFilings, filingNotes } from './filings.mjs'
import { renderPacket } from './packet.mjs'
import { pathway } from './pathway.mjs'
import { recordPacket, revisionStatus } from './history.mjs'

const day = '2026-12-31'
const parcel = {block:'9999',lot:'001',blockLot:'9999001',verified:true,geometry:true,zoning:'RH-1'}
const project = {parcel,id:'brief',revision:5,goal:{existingUse:'home',intendedUse:'same',area:220,priority:'yard'},
  options:{choice:{option:'conversion',revision:5,reason:'private'}}}
const row = {block:'9999',lot:'001',permit_number:'F100',record_id:'R12',status:'complete',data_as_of:'2026-09-10T10:11:00.000',
  permit_type_definition:'alterations',existing_use:'dwelling',proposed_use:'office',description:'PRIVATE',owner:'PRIVATE'}
const fetchRows = (rows,p=project) => saveFilings(p,rows,p.filings?.version ?? 0,day)
const doc = p => renderPacket(p,{createdAt:day})

test('queries only exact parcel and limited metadata without fetching descriptions',async()=>{
  const rows = await readFilings(parcel,async url=>{
    assert.equal(url.searchParams.get('lot'),'001')
    assert.equal(url.searchParams.get('block'),'9999')
    assert.doesNotMatch(url.searchParams.get('$select'),/owner|address|description|contact/)
    return Response.json([row])
  })
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE/)
  await assert.rejects(readFilings(parcel,async()=>Response.json([],{status:503})))
})

test('distinguishes wrong parcel, conflicting identifiers, missing dates and interrupted searches',()=>{
  for (const rows of [[{...row,lot:'002'}],[row,{...row,status:'cancelled'}],[{...row,data_as_of:''}]]) {
    assert.equal(fetchRows(rows).filings.status,'ambiguous')
    assert.throws(()=>attachFiling(fetchRows(rows),'R12','use',1))
  }
  assert.equal(fetchRows([]).filings.status,'empty')
  assert.equal(fetchRows(null).filings.status,'unavailable')
})

test('only explicit, scoped leads enter the inquiry and packet, and changed evidence reopens review',()=>{
  const found = fetchRows([row,row])
  assert.equal(found.filings.rows.length,1)
  assert.doesNotMatch(doc(found),/R12/)
  const saved = attachFiling(found,'R12','use',1)
  assert.match(pathway(saved,null,day).inquiry,/R12/)
  assert.match(doc(saved),/2026-09-10/)
  assert.match(doc(saved),/office/)
  assert.doesNotMatch(JSON.stringify(saved),/PRIVATE/)
  assert.doesNotMatch(doc({...saved,revision:6}),/R12/)
  assert.match(doc(fetchRows([row],saved)),/R12/)
  const revised = fetchRows([{...row,status:'cancelled'}],recordPacket(saved,day))
  assert.equal(revisionStatus(revised,5).packet,'Superseded')
  assert.doesNotMatch(doc(revised),/R12/)
  assert.throws(()=>attachFiling(revised,'R12','use',1),/changed/)
  assert.throws(()=>saveFilings(saved,[],1,day),/changed/)
  assert.doesNotMatch(doc(fetchRows(null,saved)),/R12/)
  assert.match(filingNotes(saved).join(' '),/lawful use/)
})
