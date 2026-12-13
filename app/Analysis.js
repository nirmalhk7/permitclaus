import { useState } from 'react'

function CopyText({label,text}) {
  const [status,setStatus] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('Copied')
    } catch {
      setStatus('Select the text to copy')
    }
  }
  return <>
    <textarea aria-label={label} readOnly value={text} rows={4} onFocus={e=>e.target.select()}/>
    <button className="copy" onClick={copy}>{status || 'Copy '+label}</button>
  </>
}

function boardStatus(board) {
  if (board.id) return 'Task '+board.state+(board.until ? ' until '+new Date(board.until).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}) : '')
  if (board.state === 'draft') return 'Draft ready. No matching task found.'
  return 'Draft ready. Board connection '+board.state+'.'
}

export default function Analysis({place}) {
  const [data,setData] = useState(null)
  const [busy,setBusy] = useState('')
  const [answer,setAnswer] = useState('')
  const [draft,setDraft] = useState('')
  const [error,setError] = useState('')

  async function request(action) {
    setBusy(action)
    setError('')
    setDraft('')
    try {
      let review
      if (action === 'check') {
        try { review = JSON.parse(answer) }
        catch { throw new Error('Paste only the JSON object from Factory.') }
      }
      const response = await fetch('/api/research',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({address:place.address,id:place.eas_baseid,action,review})
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      if (action === 'prepare') setData(result)
      else setDraft(result.draft)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  return <section className="analysis" aria-label="Parcel analysis">
    <button className="analyze" disabled={!!busy} onClick={()=>request('prepare')}>
      {busy === 'prepare' ? 'Checking DataSF and Board…' : data ? 'Refresh analysis' : 'Run parcel analysis'}
    </button>
    {data && <>
      <p role="status">DataSF · Parcel {data.facts.parcel} · {data.facts.asOf.slice(0,10)}</p>
      <details open>
        <summary>Vercel Board</summary>
        <p>{boardStatus(data.board)}</p>
        {data.board.id && <p>General · parcel/research<br/>{data.board.id}</p>}
        <CopyText label="Board task" text={data.task}/>
      </details>
      <details>
        <summary>Factory Droid</summary>
        <p>Copy this prompt into <a href="https://app.factory.ai/" target="_blank" rel="noreferrer">Factory ↗</a>. Select a Vercel AI Gateway model and confirm credits first.</p>
        <CopyText label="Droid prompt" text={data.prompt}/>
      </details>
      <label htmlFor="review">Check against DataSF</label>
      <textarea id="review" aria-label="Review JSON" rows={3} value={answer} disabled={!!busy}
        placeholder="Paste Factory’s JSON response" onChange={e=>{setAnswer(e.target.value); setDraft(''); setError('')}}/>
      <button className="copy" disabled={!!busy || !answer.trim()} onClick={()=>request('check')}>
        {busy === 'check' ? 'Checking…' : 'Check review'}
      </button>
      {draft && <div role="status"><p>{draft}</p><CopyText label="reply draft" text={draft}/></div>}
      <p>Nothing is posted or sent to Factory automatically.</p>
    </>}
    {error && <p role="alert">{error}</p>}
  </section>
}
