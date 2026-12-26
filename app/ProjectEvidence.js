import { useProjectEvidence } from './useProjectEvidence'
import ReviewFindings from './evidence/ReviewFindings'

export default function ProjectEvidence({project,report,onSave,onReview}) {
  const {status,load} = useProjectEvidence(project,onSave)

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
