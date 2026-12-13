import { useEffect, useRef, useState } from 'react'
import { Ornament } from './Holiday'

async function post(path,body,signal,onActivity) {
  const response=await fetch(path,{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  if(!response.headers.get('content-type')?.includes('application/x-ndjson')) return response.json()
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer=''
  while(true){
    const {value,done}=await reader.read()
    if(done) throw Error('Incomplete reply')
    buffer+=value
    const lines=buffer.split('\n')
    buffer=lines.pop()
    for(const line of lines){
      const item=JSON.parse(line)
      if(item.activity) onActivity?.(item.activity)
      else return item
    }
  }
}

function Evidence({item}){
  return <details className="claus-evidence">
    <summary>Frost’s review · {item.audit.replaceAll('_',' ').toLowerCase()}</summary>
    {item.issues?.map((issue,i)=><p key={i}>{issue}</p>)}
    {item.assumptions?.map((note,i)=><p key={i}>Assumption · {note}</p>)}
    {item.calculations?.map((c,i)=><p key={i}>{c.name} · Depth check {c.status} · {c.depthIn??'unknown'} in / {c.availableIn??'unknown'} in available
      {c.lowUSD!=null&&<> · {c.areaSqFt} ft² · ${c.lowUSD.toLocaleString()}–${c.highUSD.toLocaleString()}</>}</p>)}
    {item.sources?.map((s,i)=><p key={i}><a href={s.url} target="_blank" rel="noopener noreferrer">{new URL(s.url).hostname}</a> · {s.date}<br/>{s.evidence}</p>)}
  </details>
}

export default function PermitClaus({place}) {
  const [history,setHistory] = useState(() => {
    const parcel = place.parcel_number ? ` (parcel ${place.parcel_number})` : ''
    return [{
      role: 'assistant',
      text: `Hi! I’m PermitClaus, your guide to permits and planning. What would you like to know about ${place.address}${parcel}?`
    }]
  })
  const [input,setInput] = useState('')
  const [pending,setPending] = useState('')
  const [error,setError] = useState('')
  const [questions,setQuestions]=useState(null)
  const [activity,setActivity]=useState('')
  const conversation=useRef(null)
  const suggestions=useRef(null)
  useEffect(()=>{
    conversation.current??=crypto.randomUUID()
    const abort=new AbortController()
    suggestions.current=abort
    post('/api/suggestions',{address:place.address,id:place.eas_baseid,conversation:conversation.current,
      requestId:crypto.randomUUID()},abort.signal).then(result=>{
      if(!abort.signal.aborted) setQuestions(result.questions??[])
    }).catch(()=>{if(!abort.signal.aborted) setQuestions([])})
    return ()=>abort.abort()
  },[place.address,place.eas_baseid])
  const log = useRef(null)
  const controller = useRef(null)
  useEffect(()=>()=>controller.current?.abort(),[])
  useEffect(()=>{
    log.current.scrollTop = log.current.scrollHeight
  },[history,pending])

  async function send(message) {
    if (!message || controller.current) return
    suggestions.current?.abort()
    setQuestions([])
    setActivity('Sending your question…')
    controller.current = new AbortController()
    setError('')
    setPending(message)
    setInput('')
    try {
      const result=await post('/api/president',{address:place.address,id:place.eas_baseid,message,
        conversation:conversation.current,requestId:crypto.randomUUID(),
        history:history.slice(-6).map(({role,text})=>({role,text:text.slice(0,2000)}))
      },controller.current.signal,setActivity)
      if (!result.reply) {
        setError(result.error || 'PermitClaus is unavailable. Try again.')
        setInput(message)
        return
      }
      setHistory([...history,{role:'user',text:message},{role:'assistant',text:result.reply,review:result.audit?result:null}])
    } catch {
      setInput(message)
      setError('Couldn’t reach PermitClaus. Try again.')
    } finally {
      controller.current = null
      setPending('')
    }
  }

  return <aside className="info-card permit-claus-chat" aria-label="PermitClaus">
    <div className="permit-claus-chat-title">
      <span className="permit-claus-chat-avatar" aria-hidden="true"><Ornament kind="hat"/></span>
      <div><h2>PermitClaus</h2><p>Santa’s Planning Workshop</p></div>
    </div>
    <div role="log" aria-label="Conversation" ref={log}>
      {history.map(({role,text,review},i)=><div key={i}><p className={role} aria-label={role==='user'?'You':'PermitClaus'}>{text}</p>{review&&<Evidence item={review}/>}</div>)}
      {pending && <><p className="user">{pending}</p><p className="waiting">{activity}</p></>}
    </div>
    {history.length===1&&!pending&&!input&&<div className="claus-prompts">
      {questions===null?<small>Checking for suggestions…</small>:questions.length>0?<><strong>The elves suggest…</strong>
        {questions.map(q=><button type="button" key={q} onClick={()=>send(q)}>{q}</button>)}</>:
        <small>Suggestions unavailable</small>}
    </div>}
    {error && <p role="alert">{error}</p>}
    <form onSubmit={event=>{event.preventDefault();send(input.trim())}}>
      <input aria-label="Message PermitClaus" placeholder="Message PermitClaus…" maxLength={1000}
        autoComplete="off" value={input} readOnly={!!pending} enterKeyHint="send"
        onChange={event=>{setInput(event.target.value); setError('')}}/>
      <button aria-label="Send message" disabled={!!pending || !input.trim()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>
      </button>
    </form>
  </aside>
}
