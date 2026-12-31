import { outcomes } from './projects/replies.mjs'
import { earlierFilings } from './projects/filings.mjs'
import { routes } from './projects/pathway.mjs'
import { useState } from 'react'
import { completedCheck } from './projects/conditions.mjs'
import { revisionStatus } from './projects/history.mjs'
import { currentChoice } from './projects/options.mjs'

export default function ProjectHistory({project,onReview,day,reviewAllowed,context}) {
  const previousFilings = earlierFilings(project)
  const [role,setRole] = useState('')
  const [date,setDate] = useState('')
  const [next,setNext] = useState('')
  return <section aria-label="Project history" className="project-section">
    <h3>Project history</h3>
    <p>{reviewAllowed && completedCheck(project.scenarioReview,project.revision,day) ?
      'Professional scenario review recorded. City review remains separate.' : 'Professional scenario review pending.'}</p>
    {reviewAllowed && currentChoice(project,day) && <details>
      <summary>Record professional scenario review</summary>
      <form onSubmit={event => {event.preventDefault();onReview({role,date,next})}}>
        <label>Reviewer role<select value={role} onChange={event => setRole(event.target.value)} required>
          <option value="">Choose role</option><option>Architect</option><option>Permit coordinator</option><option>Planning consultant</option>
        </select></label>
        <label>Signoff date<input type="date" value={date} onChange={event => setDate(event.target.value)} required/></label>
        <label>Next action<textarea value={next} onChange={event => setNext(event.target.value)} maxLength={300} rows={2} required/></label>
        <div className="project-actions"><button>Save professional review</button></div>
      </form>
    </details>}
    {(project.history ?? []).slice().reverse().map(entry => {
      const status = revisionStatus(project,entry.revision,context)
      return <details key={entry.revision}>
        <summary>Revision {entry.revision}{entry.at && ' · '+entry.at.slice(0,10)}{status.packet && ' · '+status.packet+' packet'}</summary>
        {previousFilings.filter(row=>row.revision === entry.revision).map((row,index)=>
          <details key={index}><summary>Earlier permit attachments</summary>
            {row.notes.map((note,i)=><p key={i}>{note}</p>)}</details>)}
        {project.replies?.filter(row=>row.revision === entry.revision).map(row=>
          <details key={row.number}><summary>Owner report #{row.number} · {row.agency} · {row.channel} · {row.date} · {outcomes[row.status]}</summary>
            <p>{row.label}</p><p>Private note · {row.note}</p>
            {row.share === true && <p>Packet summary at time of entry · {row.summary}</p>}
          </details>)}
        {project.checklists?.filter(row=>row.revision === entry.revision).map(row=>
          <p key={row.version}>Owner checklist {row.version} · {routes[row.route]} · {row.contact || 'No response date'} · {row.items.length} gathered</p>)}
        {entry.snapshot?.choiceReason && <p>Reason for this choice · {entry.snapshot.choiceReason}</p>}
        {status.review && <p>{status.review.role} · {status.review.date} · Next action {status.review.next}</p>}
        {status.exportedAt && <p>Packet downloaded {status.exportedAt.slice(0,10)}.</p>}
        {entry.affected.length > 0 && <p>Affected decisions · {entry.affected.join(', ')}</p>}
        {entry.changes.length > 0 && <table className="revision-changes">
          <thead><tr><th scope="col">Fact</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
          <tbody>{entry.changes.map(change => <tr key={change.label}>
            <th scope="row">{change.label}</th><td>{change.before ?? 'Unknown'}</td><td>{change.after ?? 'Unknown'}</td>
          </tr>)}</tbody>
        </table>}
      </details>
    })}
  </section>
}
