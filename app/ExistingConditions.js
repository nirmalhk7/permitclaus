import { useState } from 'react'
import { assessConditions, completedCheck, conditionFields, confidenceLevels, factSources } from './projects/conditions.mjs'

const choices = values => Object.entries(values).map(([key,label]) => <option key={key} value={key}>{label}</option>)

function Fact({field, fact = {}, onChange}) {
  const {label, type} = field
  const update = key => event => onChange({...fact, [key]:event.target.value})
  return <fieldset className="project-fact">
    <legend>{label}</legend>
    {field.choices ?
      <select aria-label={label} value={fact.value ?? ''} onChange={update('value')}>
        <option value="">Unknown</option>{choices(field.choices)}
      </select> :
      <input aria-label={label} inputMode={type === 'inches' ? 'numeric' : type === 'area' ? 'decimal' : undefined}
        value={fact.value ?? ''} maxLength={300} placeholder="Unknown" onChange={update('value')}/>}
    {String(fact.value ?? '').trim() && <div className="project-fields">
      <label>Source<select aria-label={label+' source'} required value={fact.source ?? ''} onChange={update('source')}>
        <option value="">Choose source</option>{choices(factSources)}
      </select></label>
      <label>Source date<input aria-label={label+' source date'} type="date" required value={fact.date ?? ''} onChange={update('date')}/></label>
      <label>Confidence<select aria-label={label+' confidence'} required value={fact.confidence ?? ''} onChange={update('confidence')}>
        <option value="">Choose confidence</option>{choices(confidenceLevels)}
      </select></label>
    </div>}
  </fieldset>
}

export default function ExistingConditions({project,onSave,day}) {
  const [facts, setFacts] = useState(project.conditions?.facts ?? {})
  const [role, setRole] = useState('')
  const [date, setDate] = useState('')
  const [dirty, setDirty] = useState(false)
  const saved = project.conditions
  const result = assessConditions(saved?.facts,day)
  const checked = completedCheck(saved?.review,project.revision,day)
  return <section aria-label="Existing conditions" className="project-section">
    <h3>Existing house and garage</h3>
    <p>Measure the entire house footprint once, including the attached garage. Record garage gross and net usable area separately.</p>
    <form onSubmit={event => {
      event.preventDefault()
      const review = role || date ? {role,date} : null
      onSave(facts, review)
    }}>
      <details open={!saved || undefined}>
        <summary>Edit existing conditions</summary>
        <div className="project-fields">
          {Object.entries(conditionFields).map(([key,field]) =>
            <Fact key={key} field={field} fact={facts[key]} onChange={next => {
              setFacts(current => ({...current,[key]:next}))
              setDirty(true)
            }}/>)}
        </div>
        <p>Historic geometry is optional context. <a href="https://data.sf.gov/d/ynuv-fyni">2010 building model</a>{' · '}
          <a href="https://data.sf.gov/d/i98e-djp9">DBI permit filings</a></p>
        <label>Professional role (optional)<input maxLength={80} value={role} onChange={event => { setRole(event.target.value);setDirty(true) }}/></label>
        <label>Professional check date<input type="date" value={date} onChange={event => { setDate(event.target.value);setDirty(true) }}/></label>
        <button type="submit">Save existing conditions</button>
      </details>
    </form>
    {saved && <>
      <p>House footprint {result.houseArea === null ? 'unknown' : result.houseArea.toLocaleString('en-US',{maximumFractionDigits:2})+' ft²'}. Garage net usable area {result.garageNet === null ? 'unknown' : result.garageNet+' ft²'}.</p>
      <p>{checked && !dirty ? checked.role+' checked revision '+checked.revision+' on '+checked.date+'. City review remains separate.' : 'Professional check pending.'}</p>
    </>}
    {dirty && <p>Unsaved measurements</p>}
    <ul>{result.questions.map(question => <li key={question}>{question}</li>)}</ul>
  </section>
}
