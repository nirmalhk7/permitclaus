'use client'

import {useEffect, useRef, useState} from 'react'
import {evaluateFinding, reconcileEvidence} from './reconcile.mjs'
import styles from './evidence.module.css'

const findings = [
  ['Parcel record', 'parcel'],
  ['Mapped zoning districts', 'zoning'],
  ['Mapped height and bulk districts', 'height'],
  ['Mapped special-use districts', 'special'],
  ['Controlling rule', 'rule']
]
const statuses = {
  matched:'Records returned',
  'no-matches':'Query returned zero matches',
  timeout:'Request timed out',
  unavailable:'Source unavailable',
  archive:'Archive reference'
}

function Source({source}) {
  return <>
    <p>{statuses[source.status]}{source.values.length > 0 && ' · '+source.values.join(' · ')}</p>
    <dl>
      <dt>Source</dt><dd><a href={source.url}>{source.datasetOrSection}</a></dd>
      <dt>Source date</dt><dd>{source.sourceDate ?? 'Unknown'}{source.sourceDateBasis && ' ('+source.sourceDateBasis+')'}</dd>
      <dt>Retrieved</dt><dd>{source.retrievedAt ?? 'No successful retrieval'}</dd>
      <dt>Effective version</dt><dd>{source.effectiveVersion
        ? source.effectiveVersion.version+' · '+source.effectiveVersion.effectiveDate : 'Unverified'}</dd>
      <dt>Spatial scope</dt><dd>{source.scope}</dd>
      <dt>Revision</dt><dd>{source.revision}</dd>
    </dl>
    {source.references?.length > 0 && <ul>{source.references.map((reference, index) =>
      <li key={index}><a href={reference.url}>{reference.label}{reference.section && ' · §'+reference.section}</a></li>
    )}</ul>}
  </>
}

function ReviewQuestion({question, onReview}) {
  return <li>
    <p><strong>{question.open ? 'Open question' : 'Professionally reviewed'}</strong> · {question.text}</p>
    {question.disposition && <p>{question.disposition.reviewerRole} · {question.disposition.rationale}
      {' · Expires '+question.disposition.expiresAt}</p>}
    {question.reviewable && <details>
      <summary>Record review for this session</summary>
      <form className={styles.review} onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        onReview({
          evidenceKey:question.evidenceKey, outcome:form.get('outcome'), reviewerRole:form.get('reviewerRole').trim(),
          rationale:form.get('rationale').trim(), reviewedAt:new Date().toISOString(),
          expiresAt:new Date(form.get('expiresAt')).toISOString()
        })
      }}>
        <label>Disposition <select name="outcome">
          <option value="refer-to-planning">Refer to Planning</option>
          <option value="reviewed">Reviewed for this scope</option>
        </select></label>
        <label>Reviewer role <input name="reviewerRole" required maxLength={100} pattern=".*\S.*"/></label>
        <label>Rationale and supporting provision <textarea name="rationale" required maxLength={1000}/></label>
        <label>Expires <input name="expiresAt" type="date" required min={new Date(Date.now()+86_400_000).toISOString().slice(0,10)}/></label>
        <button type="submit">Record review</button>
      </form>
    </details>}
  </li>
}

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

  let prior = report?.previous
  while (prior && prior.revision !== report.ruleChange?.previousRevision) prior = prior.previous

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
    {report && <section aria-label="Evidence review">
      <h2>{selected.address} · {report.parcelId}</h2>
      <p>Preliminary evidence for professional review. Contact San Francisco Planning for formal determinations and permit approval.</p>
      {report.pilot === 'outside-pilot' && <p><strong>Outside the residential pilot.</strong> Refer the project to Planning.</p>}
      {report.ruleChange && <p>Rule version changed from {report.ruleChange.before.version} to {report.ruleChange.after.version}.
        {' '}Prior evidence is retained at revision {report.ruleChange.previousRevision}.</p>}
      {findings.map(([label, source]) => {
        const finding = evaluateFinding(report, {dependsOn:[source]})
        const questions = report.questions.filter(q => q.source === source)
        return <section key={source} className={styles.finding} aria-label={label}>
          <h3>{label}</h3>
          <p><strong>{finding.status === 'review-required' ? 'Review required' : 'Preliminary evidence'}</strong></p>
          {finding.sources.map(record => <Source key={record.datasetOrSection} source={record}/>)}
          {source === 'rule' && prior?.sources.rule && <details>
            <summary>Prior controlling rule · revision {prior.revision}</summary>
            <Source source={prior.sources.rule}/>
          </details>}
          {questions.length > 0 && <ul>{questions.map(question =>
            <ReviewQuestion key={question.code} question={question} onReview={review}/>
          )}</ul>}
        </section>
      })}
    </section>}
  </main>
}
