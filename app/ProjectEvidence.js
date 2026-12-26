import { useEffect, useRef, useState } from 'react'
import { evidenceRevision } from './projects/evidence.mjs'
import ReviewFindings from './evidence/ReviewFindings'

export default function ProjectEvidence({project,report,onSave,onReview}) {
  const [status,setStatus] = useState('')
  const pending = useRef(null)
  useEffect(() => {
    if (pending.current?.signal.aborted) {
      pending.current = null
      setStatus('')
    }
    return () => pending.current?.abort()
  }, [project.revision])
  async function load() {
    pending.current?.abort()
    const request = new AbortController()
    pending.current = request
    setStatus('Retrieving official parcel evidence…')
    const params = new URLSearchParams({address:project.parcel.address,id:project.parcel.easId,revision:evidenceRevision(project)})
    try {
      const response = await fetch('/api/evidence?'+params,{signal:request.signal})
      if (!response.ok) throw new Error()
      const result = await response.json()
      if (!request.signal.aborted) {
        const saved = onSave(result)
        setStatus(saved ? '' : 'Evidence was retrieved but could not be saved.')
      }
    } catch {
      if (!request.signal.aborted) setStatus('Parcel evidence unavailable. Try again or ask SF Planning to confirm the records.')
    } finally {
      if (pending.current === request && !request.signal.aborted) pending.current = null
    }
  }

  const open = report?.questions.filter(question => question.open).length ?? 0
  return <section className="project-section" aria-label="Project evidence">
    <h3>Parcel evidence</h3>
    <p>Review the city records and identify which open questions affect the work under consideration.</p>
    <button type="button" onClick={load}>{report ? 'Refresh city evidence' : 'Load city evidence'}</button>
    <p role="status">{status}</p>
    {report && <details>
      <summary>{open} open evidence {open === 1 ? 'question' : 'questions'} · Review sources and dispositions</summary>
      <ReviewFindings address={project.parcel.address} report={report} onReview={onReview}/>
    </details>}
  </section>
}
