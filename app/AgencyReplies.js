import { useState } from 'react'
import { agencies, channels, outcomes } from './projects/replies.mjs'

function ReplyFields({day}) {
  const [share,setShare] = useState(false)
  return <>
    <label>Contact channel<select required name="channel"><option value="">Choose channel</option>
      {channels.map(value=><option key={value}>{value}</option>)}</select></label>
    <label>Date of reply<input required name="date" type="date" max={day}/></label>
    <label>Next step<select name="status">{Object.entries(outcomes).map(([key,value])=>
      <option key={key} value={key}>{value}</option>)}</select></label>
    <label>Private response note<textarea required name="note" maxLength={500} rows={3}/></label>
    <label className="project-check"><input type="checkbox" checked={share} onChange={e=>setShare(e.target.checked)}/>
      <span>Include a separate summary in the review packet</span></label>
    {share && <label>Summary for the packet (omit names and contact details)
      <textarea required name="summary" maxLength={300} rows={2}/></label>}
    <button>Save response</button>
  </>
}

export default function AgencyReplies({log,day,onSave}) {
  const [key,setKey] = useState('')
  const [agency,setAgency] = useState('')
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    onSave({...Object.fromEntries(form),agency,key,version:log.version,share:form.has('summary')})
  }
  return <>
    <h3>Agency follow-up</h3>
    <p>Owner-reported, unverified. Replies do not change the checklist, establish approval or contact the City.</p>
    {log.current.map(row=><div className="path-step" key={row.number}>
      <strong>{row.agency} · {row.channel} · {row.date} · {outcomes[row.status]}</strong>
      <p>{row.label}</p><p>{row.share === true ? 'Packet summary · '+row.summary : 'Note stays in local history.'}</p>
    </div>)}
    {log.version > log.current.length && <p>See project history for earlier replies. Reconfirm questions after scope, route or record changes.</p>}
    <details>
      <summary>Record an agency response</summary>
      <p>The most recent response date takes precedence for each agency and question. For replies on the same date, the last saved reply takes precedence. Earlier replies and private notes stay in local history.</p>
      <form onSubmit={submit}>
        <label>Question or material<select required value={key} onChange={e=>setKey(e.target.value)} style={{maxWidth:'100%'}}>
          <option value="">Choose a question</option>
          {log.topics.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}
        </select></label>
        {key && <p>{log.topics.find(t=>t.key === key)?.label}</p>}
        <label>Agency<select required value={agency} onChange={e=>setAgency(e.target.value)}>
          <option value="">Choose agency</option>{agencies.map(value=><option key={value}>{value}</option>)}</select></label>
        <ReplyFields key={key+agency} day={day}/>
      </form>
    </details>
  </>
}
