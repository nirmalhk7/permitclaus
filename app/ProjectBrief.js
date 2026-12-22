import { useEffect, useState } from 'react'
import ExistingConditions from './ExistingConditions'
import ProjectOptions from './ProjectOptions'
import ReviewPacket from './ReviewPacket'
import ProjectEvidence from './ProjectEvidence'
import ProjectYard from './ProjectYard'
import { measuredHouseKey, readYardInput } from './projects/yard.mjs'
import { currentEvidence, saveDisposition, saveEvidence, saveYardRule } from './projects/evidence.mjs'
import ProjectHistory from './ProjectHistory'
import PilotLog from './PilotLog'
import { recordPacket, recordScenarioReview } from './projects/history.mjs'
import { saveOptions } from './projects/options.mjs'
import { saveConditions } from './projects/conditions.mjs'
import {
  createBrief, emptyGoal, existingUses, intendedUses, priorities, projectScope,
  readBriefs, saveBrief, updateProject, writeBriefs,
} from './projects/brief.mjs'

const guidance = {
  outside:'Outside the residential pilot. Ask SF Planning which review applies to this zoning district.',
  planning:'Ask SF Planning which records establish existing use and whether the intended use needs a separate review.',
  geometry:'Geometry is unavailable. Save notes here and verify a parcel boundary before comparing work.',
  pilot:'Investigate an attached garage conversion and a one-story rear addition for the same dwelling. City review is required to establish what can be permitted.',
}

function Choice({label, values, value, onChange}) {
  return <label>{label}<select value={value} onChange={event => onChange(event.target.value)}>
    {Object.entries(values).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
  </select></label>
}

export default function ProjectBrief({parcel}) {
  const [records, setRecords] = useState(null)
  const [draft, setDraft] = useState(null)
  const [goal, setGoal] = useState(emptyGoal)
  const [message, setMessage] = useState('')
  const [dirty, setDirty] = useState(false)
  function open(project) {
    setDraft(project)
    setGoal(project?.goal ?? emptyGoal)
    setDirty(false)
  }

  useEffect(() => {
    try {
      const data = readBriefs(localStorage, parcel)
      setRecords(data)
      open(data.projects.find(project => project.id === data.active))
    } catch {
      setRecords({projects:[],active:null})
      setMessage('Local briefs are unavailable on this device.')
    }
  }, [])

  function change(key, value) {
    setGoal(current => ({...current, [key]:value}))
    setDirty(true)
    setMessage('')
  }

  function update(action, success, preserveGoal = false) {
    try {
      const current = readBriefs(localStorage, parcel)
      const next = action(current)
      writeBriefs(localStorage, parcel, next)
      setRecords(next)
      const saved = next.projects.find(project => project.id === next.active)
      if (preserveGoal) setDraft(saved)
      else open(saved)
      setMessage(success)
      return true
    } catch (error) {
      setMessage('Unsaved. ' + (error.name === 'Error' ? error.message : 'Local storage is unavailable. Try again.'))
      return false
    }
  }

  function saveProjectChange(mutate, success) {
    return update(current => updateProject(current, draft, mutate), success, true)
  }

  const scope = projectScope(parcel, goal)
  const evidence = draft ? currentEvidence(draft) : null
  return <section id="project-brief" className="info-card project-card" aria-label="Project brief">
    <h2>Project brief</h2>
    <p>{parcel.verified ? 'Verified city parcel · Block / lot ' + parcel.block + ' / ' + parcel.lot : 'Parcel unverified · Location notes only'}</p>
    {scope !== 'geometry' && <p>{guidance[scope]}</p>}
    {!parcel.geometry && <p>{guidance.geometry}</p>}
    {records && <>
      <div className="project-actions">
        {records.projects.length > 0 && <label>Saved briefs<select value={draft?.id || ''} onChange={event => {
          const id = event.target.value || null
          update(current => ({...current,active:id}), '')
        }}>
          <option value="">New brief</option>
          {records.projects.map(project => <option key={project.id} value={project.id}>Brief {project.number}</option>)}
        </select></label>}
        {draft && <button type="button" onClick={() => { open(null); setMessage('') }}>New brief</button>}
      </div>
      <form onSubmit={event => {
        event.preventDefault()
        update(current => saveBrief(current, {...(draft || createBrief(parcel)), parcel}, goal), 'Brief saved on this device.')
      }}>
        <div className="project-fields">
          <Choice label="Existing use" values={existingUses} value={goal.existingUse} onChange={value => change('existingUse',value)}/>
          <Choice label="Intended use" values={intendedUses} value={goal.intendedUse} onChange={value => change('intendedUse',value)}/>
          <label>Extra usable area (ft²)<input required inputMode="decimal" value={goal.area} onChange={event => change('area',event.target.value)}/></label>
          <label>Brief notes <textarea value={goal.notes ?? ''} maxLength={1000} rows={2} onChange={event => change('notes',event.target.value)}/></label>
          <Choice label="Priority" values={priorities} value={goal.priority} onChange={value => change('priority',value)}/>
        </div>
        <div className="project-actions">
          <button type="submit">Save brief</button>
          {draft && <button type="button" onClick={() => update(current => {
            const previous = current.projects.find(project => project.id === draft.id)
            if (previous?.revision !== draft.revision) throw new Error('This brief changed in another tab. Reopen it before deleting.')
            const projects = current.projects.filter(project => project.id !== draft.id)
            return {...current,projects,active:projects[0]?.id ?? null}
          }, 'Brief deleted from this device.')}>Delete brief</button>}
        </div>
      </form>
    </>}
    {draft && projectScope(parcel, draft.goal) === 'pilot' &&
      <ExistingConditions key={'conditions:'+draft.id+':'+JSON.stringify(draft.conditions)} project={draft} onSave={(facts, review) =>
        saveProjectChange(project => saveConditions(project, facts, review), 'Existing conditions saved on this device.')}/>}
    {draft && projectScope(parcel, draft.goal) === 'pilot' &&
      <ProjectOptions key={'options:'+draft.id+':'+JSON.stringify(draft.options)} project={draft} evidence={evidence} onSave={input =>
        saveProjectChange(project => saveOptions(project, input), 'Comparison saved on this device.')}/>}
    {draft && <>
      {parcel.verified && <ProjectEvidence key={'evidence:'+draft.id} project={draft} report={evidence}
        onSave={report => saveProjectChange(project => saveEvidence(project,report), 'Parcel evidence saved.')}
        onReview={disposition => saveProjectChange(project => saveDisposition(project,disposition), 'Evidence disposition saved.')}/>}
      {projectScope(parcel,draft.goal) === 'pilot' && <ProjectYard key={'yard:'+draft.id+':'+(draft.rearYard?.revision ?? '')}
        project={draft} evidence={evidence} onSave={input =>
          saveProjectChange(project => {
            const yard = readYardInput(input)
            const next = saveYardRule(project,yard.rule)
            return {...next,rearYard:{...yard,revision:next.revision,measuredHouse:measuredHouseKey(project.conditions?.facts)}}
          }, 'Reviewed yard case saved.')}/>}
      <ReviewPacket project={draft} evidence={evidence} onExport={at =>
        saveProjectChange(project => recordPacket(project,at), 'Packet recorded in project history.')}/>
      <ProjectHistory key={'history:'+draft.id+':'+draft.revision} project={draft} onReview={review =>
        saveProjectChange(project => recordScenarioReview(project,review), 'Professional review saved on this device.')}/>
      <PilotLog/>
    </>}
    <p role="status">{message || (draft && !dirty ? 'Saved revision ' + draft.revision : '')}
      {dirty && !message.startsWith('Unsaved.') && <>{message && ' '}Unsaved changes</>}
    </p>
  </section>
}
