import { useState } from 'react'
import { nextEvidence } from './projects/next-evidence.mjs'
import { compareOptions, currentChoice, decisionChecks, footprintEvidence, needsAdditionRectangleReview, optionFields, optionNames } from './projects/options.mjs'

function OptionCard({option}) {
  const ft = value => value === null ? 'Unknown' : value.toLocaleString('en-US')+' ft²'
  const delta = option.delta
  const difference = Math.abs(delta)
  const displayedDifference = difference < 0.01 ? 'Less than 0.01 ft²' : ft(Math.round(difference*100)/100)
  const goal = delta === null ? 'Unknown against goal' :
    delta === 0 ? 'Meets area goal' : displayedDifference+(delta < 0 ? ' short of goal' : ' above goal')
  return <article className="project-option" aria-label={option.name}>
    <h4>{option.name}</h4>
    <dl>
      <div><dt>Net usable gain</dt><dd>{ft(option.gain)} · {goal}</dd></div>
      <div><dt>Added footprint</dt><dd>{ft(option.footprint)}</dd></div>
      <div data-priority={option.priority === 'parking'}><dt>Parking and storage</dt><dd>{option.parking}</dd></div>
      <div data-priority={option.priority === 'yard'}><dt>Yard use</dt><dd>{option.yard}</dd></div>
      <div data-priority={option.priority === 'disruption'}><dt>Occupant disruption</dt><dd>{option.disruption}</dd></div>
      <div><dt>Evidence</dt><dd>{option.evidence}</dd></div>
      <div><dt>Cost and budget</dt><dd>{option.costEvidence}</dd></div>
    </dl>
    <p>{option.question} <strong>{option.reviewer}</strong></p>
  </article>
}

export default function ProjectOptions({project,evidence,onSave,day}) {
  const choice = currentChoice(project,day)
  const [estimates,setEstimates] = useState(project.options?.estimates ?? {})
  const [decision,setDecision] = useState(null)
  const current = decision?.revision === project.revision
    ? decision : {selected:choice?.option ?? '',reason:choice?.reason ?? ''}
  function selectOption(event) {
    const selected = event.target.value
    if (selected !== current.selected) setDecision({selected,reason:'',revision:project.revision})
  }
  const changeReason = event => setDecision({...current,reason:event.target.value,revision:project.revision})
  const options = compareOptions(project,day)
  const checks = decisionChecks(project,evidence,options,day)
  const [range,setRange] = useState({min:'',max:''})
  const rangeValues = range.min !== '' && range.max !== '' ? {min:Number(range.min),max:Number(range.max)} : null
  const next = nextEvidence(project,evidence,rangeValues,day)
  const changeEstimate = key => event => setEstimates(current => ({...current,[key]:event.target.value}))
  const recheckAddition = project.rearYard && project.options?.estimates?.additionFootprint != null &&
    needsAdditionRectangleReview(project)
  function saveComparison(event) {
    event.preventDefault()
    const confirmAddition = event.currentTarget.elements.namedItem('confirmAddition')?.checked === true
    onSave({...estimates,selected:current.selected,reason:current.reason,confirmAddition})
  }
  return <section aria-label="Option comparison" className="project-section">
    <h3>Compare two options</h3>
    {options.length ? <>
      <section aria-label="Next evidence decision"><h4>Next evidence decision · revision {next.revision}</h4><p>{next.fact}</p><p>Responsible: {next.role}. Source: {next.source}. Depends on: {next.dependency}.</p><label>Survey available-depth range minimum (in)<input type="number" min="0" step="1" value={range.min} onChange={event => setRange(current => ({...current,min:event.target.value}))}/></label><label>Maximum (in)<input type="number" min="0" step="1" value={range.max} onChange={event => setRange(current => ({...current,max:event.target.value}))}/></label><p>Range is temporary and not included in the downloaded packet. Review prompt only; city approval and review route remain unconfirmed.</p></section>
      <p>Owner goal {project.goal.area} ft² of extra usable area. Estimates are preliminary and remain subject to measurement and city review.</p>
      {checks.length > 0 && <section aria-label="What separates the options">
        <h4>What separates the options</h4>
        <ul>{checks.map(check => <li key={check}>{check}</li>)}</ul>
        <p>Other constraints still need review before choosing a design.</p>
      </section>}
      <div className="project-options">{options.map(option => <OptionCard key={option.id} option={option}/>)}</div>
      <p>{footprintEvidence(project)}</p>
      <form onSubmit={saveComparison}>
        <div className="project-fields">
          {Object.entries(optionFields).map(([key,label]) =>
            <label key={key}>{label}<input value={estimates[key] ?? ''} inputMode="decimal" onChange={changeEstimate(key)} placeholder="Unknown"/></label>)}
          <label>Estimated footprint plan sheet and revision<input value={estimates.additionPlanReference ?? ''} onChange={changeEstimate('additionPlanReference')} maxLength={200}/></label>
          {recheckAddition && <label className="project-check" key={project.rearYard.revision}>
            <input name="confirmAddition" type="checkbox"/> I checked the addition estimate against this modeled rectangle and plan revision
          </label>}
          <label>Option to investigate<select value={current.selected} onChange={selectOption}>
            <option value="">Undecided</option>
            {Object.entries(optionNames).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {current.selected && <label>Reason for this choice<textarea value={current.reason} onChange={changeReason} rows={2} maxLength={500} required/></label>}
        </div>
        <div className="project-actions"><button type="submit">Save comparison</button></div>
      </form>
      {choice && <p>Selected for investigation on revision {choice.revision}. {optionNames[choice.option]}.</p>}
      {!choice && project.options?.choice && <p>Inputs changed. Revisit the previous choice before proceeding.</p>}
    </> : <p>Ask an architect to review this site outside the attached-garage and one-home scope.</p>}
  </section>
}
