import { useProjectEvidence } from './useProjectEvidence'
import ReviewFindings from './evidence/ReviewFindings'
import { pilotExclusionNotice, retainedPilotExclusion } from './projects/parcel-scope.mjs'

function EarlierReviews({report}) {
  const earlier = report.dispositions.filter(entry => !report.questions.some(question => question.disposition === entry))
  if (!earlier.length) return null
  return <details>
    <summary>Earlier professional dispositions</summary>
    <p>These reviews do not close a question for the current proposal.</p>
    <ul>{earlier.map((entry,index) => <li key={index}>
      {entry.outcome === 'reviewed' ? 'Reviewed for the recorded scope' : 'Referred to Planning'}
      {' · Revision '}{entry.projectRevision ?? 'unrecorded'} · {entry.reviewerRole} · {entry.rationale}
      {' · Recorded '+entry.reviewedAt+' · Expires '+entry.expiresAt}
    </li>)}</ul>
  </details>
}

export default function ProjectEvidence({project,report,onSave,onReview}) {
  const {status,load} = useProjectEvidence(project,onSave)

  const open = report?.questions.filter(question => question.open).length ?? 0
  return <section className="project-section" aria-label="Project evidence">
    <h3>Parcel evidence</h3>
    <p>Review the city records and identify which open questions affect the work under consideration.</p>
    {report && report.pilot !== 'outside-pilot' && retainedPilotExclusion(project) && <p>{pilotExclusionNotice}</p>}
    <button type="button" onClick={load}>{report ? 'Refresh city evidence' : 'Load city evidence'}</button>
    <p role="status">{status}</p>
    {report && <details>
      <summary>{open} open evidence {open === 1 ? 'question' : 'questions'} · Review sources and dispositions</summary>
      <ReviewFindings address={project.parcel.address} report={report} onReview={onReview}/>
      <EarlierReviews report={report}/>
    </details>}
  </section>
}
