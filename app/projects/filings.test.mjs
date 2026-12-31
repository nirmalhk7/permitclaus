import test from 'node:test'
import assert from 'node:assert/strict'
import { readFilings } from '../api/filings/load.mjs'
import { attachFiling, saveFilings, earlierFilings, filingNotes } from './filings.mjs'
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

test('the source status never fills missing issuance or completion dates',()=>{
  const found = fetchRows([{...row,filed_date:'2026-07-01',issued_date:'2026-08-03'}])
  const html = doc(attachFiling(found,'R12','work',1))
  assert.match(html,/Filed 2026-07-01 · Reported issuance 2026-08-03 · Reported completion unknown/)
  assert.match(html,/Reported status complete/)
  assert.match(html,/https:\/\/dbiweb02.sfgov.org\/Dbi_rep_req\/Default2.aspx/)
  assert.match(html,/https:\/\/www.sf.gov\/file\/form-3-8-building-permit/)
  assert.match(html,/Form 3 for other agencies’ review or Form 8 for over-the-counter issuance/)
})

test('partial result sets disclose coverage, repeated permits and different recorded uses',()=>{
  const rows = Array.from({length:21},(_,index)=>({...row,record_id:'R'+index,existing_use:index ? 'office' : 'dwelling'}))
  const project = fetchRows(rows)
  const notes = filingNotes(project).join(' ')
  assert.equal(project.filings.rows.length,20)
  assert.match(notes,/first 20 rows/)
  assert.match(notes,/Multiple rows share/)
  assert.match(notes,/existing uses differ/)
  assert.throws(()=>attachFiling(project,'R20','work',1))
})

test('withholds contradictory or malformed reported event dates while retaining genuinely missing dates',()=>{
  for (const key of ['filed_date','issued_date','completed_date','status_date']) {
    for (const value of ['2031-09-02','2026-09-11','2026-02-30','2026-01-01oops']) {
      const result = fetchRows([{...row,[key]:value}])
      assert.equal(result.filings.status,'ambiguous',key+' '+value)
      assert.throws(()=>attachFiling(result,'R12','use',1))
    }
  }
  assert.equal(fetchRows([{...row,issued_date:'2026-09-10T00:00:00.000'}]).filings.status,'matched')
})

test('orders every available pair of filing, issuance and completion days independently of status',()=>{
  const values = ['', '2026-03-01', '2026-04-02', '2026-04-02T14:30:00.000']
  for (const filed_date of values) for (const issued_date of values) for (const completed_date of values) {
    const dates = {filed_date,issued_date,completed_date}
    const [filed,issued,completed] = Object.values(dates).map(value=>Date.parse(value.slice(0,10)))
    const reversed = issued < filed || completed < filed || completed < issued
    const result = fetchRows([{...row,...dates,status_date:'2026-02-01'}])
    assert.equal(result.filings.status,reversed ? 'ambiguous' : 'matched',JSON.stringify(dates))
  }
})

test('rechecks a previously attached filing when reopening a saved brief',()=>{
  const legacy = attachFiling(fetchRows([row]),'R12','work',1)
  Object.assign(legacy.filings.rows[0],{filed_date:'2026-04-02',completed_date:'2026-04-01'})
  assert.match(doc(legacy),/Confirm the event dates with DBI/)
  assert.doesNotMatch(doc(legacy),/F100/)
  assert.throws(()=>attachFiling(legacy,'R12','use',2))
})

test('history flags legacy contradictions after revision, repeated search or corrected source',()=>{
  const valid = attachFiling(fetchRows([{...row,filed_date:'2026-04-02',issued_date:'2026-05-01'}]),'R12','work',1)
  const legacy = structuredClone(valid)
  legacy.filings.rows[0].issued_date = '2026-03-01'
  const history = p=>earlierFilings(p)[0].notes.join(' ')
  for (const p of [{...legacy,revision:6},fetchRows(legacy.filings.rows,legacy),fetchRows(valid.filings.rows,legacy)]) {
    assert.match(history(p),/Confirm the event dates with DBI/)
    assert.match(history(p),/Reported issuance 2026-03-01/)
    assert.doesNotMatch(doc(p),/Reported issuance 2026-03-01/)
  }
  assert.doesNotMatch(history({...valid,revision:6}),/out of order/)
})
