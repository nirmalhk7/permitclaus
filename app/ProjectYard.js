import RearYardComparison from './rear-yard/RearYardComparison'
import { independentlyCheckDepth } from './rear-yard/arithmetic.mjs'
import { createYardCase, surveyFields } from './projects/yard.mjs'

const verifyDepth = async request => independentlyCheckDepth(request)
const ruleFields = {
  sourceUrl:'Controlling source URL',
  sourceLabel:'Planning Code section or controlling document',
  controllingText:'Controlling text',
  version:'Effective rule version',
  effectiveDate:'Rule effective date',
  reviewer:'Qualified reviewer role',
  rationale:'Applicability rationale',
}

export default function ProjectYard({project,evidence,onSave,day}) {
  if (!evidence || evidence.pilot === 'outside-pilot') return null
  const yard = project.rearYard
  const reviewCase = createYardCase(project,evidence,day)
  return <section className="project-section" aria-label="Reviewed rear-yard constraint">
    <h3>Rear-yard constraint</h3>
    <p>A partial depth check for a measured rectangular interior RH-1 lot. Use reviewer-verified survey dimensions in whole inches.</p>
    <details>
      <summary>{yard ? 'Edit reviewed survey and rule' : 'Enter reviewed survey and rule'}</summary>
      <form onSubmit={event => {
        event.preventDefault()
        onSave(Object.fromEntries(new FormData(event.currentTarget)))
      }}>
        <label className="project-check"><input name="interior" type="checkbox" defaultChecked={yard?.interior} required/> Survey confirms a rectangular interior lot with identified front and rear edges</label>
        <label>Survey and orientation reference<input name="measurementRef" maxLength={200} required defaultValue={yard?.measurementRef}/></label>
        <label>Modeled addition plan sheet and revision<input name="planReference" maxLength={200} defaultValue={yard?.planReference}/></label>
        <label className="project-check"><input name="noOther" type="checkbox" defaultChecked={yard?.noOther}/> Verified no other structures on the parcel</label>
        <div className="survey-fields">
          {Object.entries(surveyFields).map(([key,label]) =>
            <label key={key}>{label}<input name={key} inputMode="numeric" required defaultValue={yard?.[key]}/></label>)}
        </div>
        {Object.entries(ruleFields).map(([key,label]) => <label key={key}>{label}
          {key === 'controllingText' || key === 'rationale' ?
            <textarea name={key} required maxLength={1000} rows={2} defaultValue={yard?.rule?.[key]}/> :
            <input name={key} type={key === 'effectiveDate' ? 'date' : key === 'sourceUrl' ? 'url' : 'text'}
              required maxLength={200} defaultValue={yard?.rule?.[key]}/>}
        </label>)}
        <div className="project-actions"><button>Save reviewed yard case</button></div>
      </form>
    </details>
    {reviewCase && <RearYardComparison reviewCase={reviewCase} verifyDepth={verifyDepth}/>}
  </section>
}
