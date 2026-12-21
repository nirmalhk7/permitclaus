import { useEffect, useState } from 'react'
import { downloadFile } from './ReviewPacket'
import { addPilotEntry, anonymousRows, correctionReasons, pilotStorageKey, pilotSummary } from './projects/pilot.mjs'

export default function PilotLog() {
  const [entries,setEntries] = useState([])
  const [status,setStatus] = useState('')
  const [paid,setPaid] = useState(false)
  const [confirmDelete,setConfirmDelete] = useState(false)
  const summary = pilotSummary(entries)

  function read() {
    const raw = localStorage.getItem(pilotStorageKey)
    return raw ? JSON.parse(raw) : []
  }
  useEffect(() => {
    try { setEntries(read()) } catch { setStatus('Local pilot log unavailable.') }
  }, [])

  function update(change,message) {
    try {
      const next = change(read())
      if (next.length) localStorage.setItem(pilotStorageKey,JSON.stringify(next))
      else localStorage.removeItem(pilotStorageKey)
      setEntries(next)
      setStatus(message)
      return true
    } catch (error) {
      setStatus('Unsaved. '+(error.name === 'Error' ? error.message : 'Local storage unavailable.'))
      return false
    }
  }
  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    if (update(current => addPilotEntry(current,fields),'Outcome saved.')) {
      form.reset()
      setPaid(false)
    }
  }
  return <details className="project-section">
    <summary>Private pilot log</summary>
    <p>Use anonymous firm and job codes and keep the same codes across revisions. Use a different job code for a separate order. Entries stay in this browser.</p>
    <form onSubmit={submit}>
      <div className="project-fields">
        <label>Anonymous firm code<input name="firm" required maxLength={30} autoComplete="off"/></label>
        <label>Anonymous job code<input name="job" required maxLength={30} autoComplete="off"/></label>
        <label>Baseline minutes<input name="baseline" inputMode="decimal"/></label>
        <label>Actual preparation minutes<input name="actual" inputMode="decimal"/></label>
        <label>Reviewer minutes<input name="reviewer" inputMode="decimal"/></label>
        <label>Correction reason<select name="reason">{Object.entries(correctionReasons).map(([key,name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        <label className="project-check"><input name="meeting" type="checkbox"/> Used in a client meeting</label>
        <label className="project-check"><input name="confirmed" type="checkbox" checked={paid} onChange={event => setPaid(event.target.checked)}/> Manually confirmed paid order</label>
        {paid && <label>Private confirmation reference<input name="reference" required maxLength={80} autoComplete="off"/></label>}
      </div>
      <div className="project-actions"><button>Save pilot outcome</button></div>
    </form>
    {entries.length > 0 && <>
      <p>{summary.payingFirms} paying firms · {summary.paidOrders} distinct paid orders · {summary.repeatOrders} repeat orders</p>
      <p>{summary.jobsUsed} jobs used in a client meeting · {summary.missingPairs} rows with missing time pairs · {summary.reviewerMinutes} reviewer minutes</p>
      <p>Median preparation time saved {summary.medianSaved === null ? 'unknown' : summary.medianSaved+' minutes'}.</p>
      <div className="project-actions">
        <button type="button" onClick={() => downloadFile(JSON.stringify(anonymousRows(entries),null,2),'application/json','permit-claus-anonymous-outcomes.json')}>Export anonymous outcomes</button>
        {confirmDelete ?
          <><button type="button" onClick={() => {update(() => [],'Pilot log deleted from this device.');setConfirmDelete(false)}}>Confirm delete pilot log</button>
            <button type="button" onClick={() => setConfirmDelete(false)}>Cancel</button></> :
          <button type="button" onClick={() => setConfirmDelete(true)}>Delete pilot log</button>}
      </div>
    </>}
    <p role="status">{status}</p>
  </details>
}
