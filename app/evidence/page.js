'use client'

import {useEffect, useRef, useState} from 'react'
import {reconcileEvidence} from './reconcile.mjs'
import ReviewFindings from './ReviewFindings'
import styles from './evidence.module.css'

export default function EvidencePage() {
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState([])
  const [selected, setSelected] = useState(null)
  const [report, setReport] = useState(null)
  const [status, setStatus] = useState('')
  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])

  function start(message) {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setStatus(message)
    return controller.signal
  }

  async function find(event) {
    event.preventDefault()
    setMatches([])
    setSelected(null)
    setReport(null)
    const signal = start('Searching San Francisco addresses…')
    try {
      const response = await fetch('/api/search?'+new URLSearchParams({q:query.trim()}), {signal})
      if (!response.ok) throw new Error()
      const results = await response.json()
      if (signal.aborted) return
      setMatches(results)
      setStatus(results.length ? '' : 'No San Francisco address matches.')
    } catch {
      if (!signal.aborted) setStatus('Address search unavailable. Try again.')
    }
  }

  async function select(place) {
    setSelected(place)
    setReport(null)
    const signal = start('Retrieving parcel evidence…')
    const params = new URLSearchParams({address:place.address, id:place.eas_baseid})
    try {
      const response = await fetch('/api/evidence?'+params, {signal})
      if (!response.ok) throw new Error()
      const evidence = await response.json()
      if (signal.aborted) return
      setReport(evidence)
      setStatus('')
    } catch {
      if (!signal.aborted) setStatus('Parcel evidence unavailable. Try this address again.')
    }
  }

  function review(disposition) {
    const now = new Date().toISOString()
    if (!disposition.reviewerRole || !disposition.rationale || disposition.expiresAt <= now) {
      setStatus('Enter a reviewer role, a rationale and a future expiry.')
      return
    }
    setReport(reconcileEvidence({...report, prior:report.previous, asOf:now,
      dispositions:[...report.dispositions, disposition]}))
    setStatus('Review recorded for this session.')
  }

  return <main className={styles.page}>
    <a href="/">Permit Claus parcel map</a>
    <h1>Parcel evidence review</h1>
    <form className={styles.search} onSubmit={find}>
      <label htmlFor="parcel-address">San Francisco address</label>
      <input id="parcel-address" required maxLength={160} value={query}
        onChange={event => {
          pending.current?.abort()
          setQuery(event.target.value)
          setMatches([])
          setReport(null)
          setSelected(null)
          setStatus('')
        }}/>
      <button type="submit">Find address</button>
    </form>
    <p role="status">{status}</p>
    {matches.length > 0 && <ul className={styles.matches} aria-label="Matching addresses">
      {matches.map(place => <li key={place.eas_baseid}>
        <button type="button" aria-pressed={selected?.eas_baseid === place.eas_baseid}
          onClick={() => select(place)}>{place.address} · {place.parcel_number || 'No parcel identifier'}</button>
      </li>)}
    </ul>}
    {report && <ReviewFindings address={selected.address} report={report} onReview={review} sessionOnly/>}
  </main>
}
