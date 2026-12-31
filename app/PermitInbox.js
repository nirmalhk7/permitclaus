import Inquiry from './Inquiry'
import { useState } from 'react'
import { currentFilings, dataset, filingLabel, filingSummary, purposes, recordsOffice, filingNotes } from './projects/filings.mjs'
import { usePendingEvidence } from './usePendingEvidence'

function Filing({row,saved,onAttach}) {
  const id = row.record_id
  const attached = saved.links.find(link=>link.id === id)
  function submit(event) {
    event.preventDefault()
    const purpose = new FormData(event.currentTarget).get('purpose')
    onAttach(id,purpose,saved.version)
  }
  return <li className="path-step">
    <p>{filingLabel(row)}</p>
    {attached && <p><strong>Attached</strong> · {purposes[attached.purpose]}</p>}
    <form onSubmit={submit}>
      <label>Relevance of record {id}
        <select name="purpose" defaultValue={attached?.purpose ?? ''} required>
          <option value="">Choose a question</option>
          {Object.entries(purposes).map(([value,text])=><option key={value} value={value}>{text}</option>)}
        </select>
      </label>
      <div className="project-actions">
        <button>{attached ? 'Update' : 'Attach'} record {id}</button>
        {attached && <button type="button" onClick={()=>onAttach(id,'',saved.version)}>Detach record {id}</button>}
      </div>
    </form>
  </li>
}

export default function PermitInbox({project,onRefresh,onAttach}) {
  const [status,setStatus] = useState('')
  const {start,finish} = usePendingEvidence(project.revision,setStatus)
  const saved = currentFilings(project)
  const {block,lot} = project.parcel
  async function refresh() {
    const request = start()
    setStatus('Checking permit filings…')
    let rows = null
    try {
      const params = new URLSearchParams({block,lot})
      const response = await fetch('/api/filings?'+params,{signal:request.signal,cache:'no-store'})
      if (response.ok) rows = await response.json()
    } catch { /* An interrupted search must never become zero records. */ }
    if (request.signal.aborted) return
    const ok = onRefresh(rows,project.filings?.version ?? 0)
    setStatus(ok ? '' : 'Refresh could not be saved. Reopen the brief.')
    finish(request)
  }
  return <section className="project-section" aria-label="Permit records">
    <h3>Investigate prior work</h3>
    <p>Search <a href={dataset} target="_blank" rel="noreferrer">DataSF building permits</a> for {block} / {lot}. Review up to 20 recent rows. Only attached records enter the inquiry and packet.</p>
    <p>Changed or unavailable results reopen all attachments. Recheck them after a project revision.</p>
    <button onClick={refresh}>{saved ? 'Refresh permit records' : 'Find permit records'}</button>
    <p role="status">{status}</p>
    {saved && <>
      {filingSummary(saved).map(note=><p key={note}>{note}</p>)}
      <Inquiry key={'records'+saved.version} office="DBI Records" label="Records question" href={recordsOffice}
        text={['Block / lot '+block+' / '+lot+' · Revision '+project.revision,
          'Which permit records, stamped plans and final inspections document the existing use and prior work for this parcel?',
          ...filingNotes(project),dataset].join('\n')}/>
      <ul key={saved.version}>{saved.rows.map(row=>
        <Filing key={row.record_id} row={row} saved={saved} onAttach={onAttach}/>)}</ul>
    </>}
  </section>
}
