import PermitInbox from './PermitInbox'
import { attachFiling, saveFilings } from './projects/filings.mjs'
import { assessmentDay } from './projects/conditions.mjs'
import { useState } from 'react'
import { pathway, routes, processGuide } from './projects/pathway.mjs'

function Inquiry({plan}) {
  const [notice,setNotice] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(plan.inquiry)
      setNotice('Copied. Review before sharing.')
    } catch {
      setNotice('Select the text above and copy it manually.')
    }
  }
  return <details>
    <summary>Prepare a question for the Planning Counter</summary>
    <label>Inquiry for review<textarea readOnly rows={8} value={plan.inquiry} onFocus={event=>event.target.select()}/></label>
    <div className="project-actions">
      <button type="button" onClick={copy}>Copy inquiry</button>
      <a href="https://sfplanning.org/planning-counter" target="_blank" rel="noreferrer">Planning Counter</a>
    </div>
    <p role="status">{notice}</p>
  </details>
}

function Checklist({plan,onSave}) {
  const [route,setRoute] = useState(plan.route)
  const changed = route !== plan.route
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    onSave({route,contact:form.get('contact'),items:form.getAll('gathered'),version:plan.version})
  }
  return <form onSubmit={submit}>
    <p>{plan.context}</p>
    {plan.warnings.length > 0 && <div className="path-warning">
      <strong>Resolve with Planning</strong>
      <ul>{plan.warnings.map((warning,i)=><li key={i}>{warning}</li>)}</ul>
    </div>}
    <Inquiry key={plan.filingVersion} plan={plan}/>
    <a href={processGuide} target="_blank" rel="noreferrer">Compare City review routes</a>
    <label>Route reported by Planning
      <select value={route} onChange={event=>setRoute(event.target.value)}>
        {Object.entries(routes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    {route !== 'unknown' && <label>Planning response date
      <input type="date" required name="contact" key={route} defaultValue={changed ? '' : plan.contact}/>
    </label>}
    {changed && <p role="status">Save the new route to update the document list. Check supporting materials again.</p>}
    <strong>Saved checklist · {plan.summary}</strong>
    <p>Mark materials you have gathered. The packet includes saved progress and your reported route. A new project revision starts a fresh list.</p>
    {plan.items.map(item=><div className="path-step" key={item.id}>
      <label className="project-check"><input type="checkbox" name="gathered" value={item.id} defaultChecked={item.gathered}/>
        <span>{item.owner} · {item.action}</span></label>
      <a href={item.url} target="_blank" rel="noreferrer">{item.label}</a>
    </div>)}
    <p>Sources checked {plan.checked}. City requirements, fees and approval remain unconfirmed.</p>
    <button>Save permit checklist</button>
  </form>
}

export default function PermitPath({project,parcel,evidence,day,onSave,onChange}) {
  const plan = pathway(project,evidence,day,parcel)
  if (!plan) return null
  return <section className="project-section" aria-label="Permit preparation">
    <PermitInbox key={project.id+':'+project.revision} project={project}
      onRefresh={(rows,version)=>onChange(p=>saveFilings(p,rows,version,assessmentDay()),'Permit search saved.')}
      onAttach={(id,purpose,version)=>onChange(p=>attachFiling(p,id,purpose,version),'Permit inquiry updated.')}/>
    <h3>Prepare for permit review</h3>
    <Checklist key={project.id+':'+project.revision+':'+plan.version} plan={plan} onSave={onSave}/>
  </section>
}
