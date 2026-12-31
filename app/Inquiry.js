import { useState } from 'react'

export default function Inquiry({text,office,href,label}) {
  const [notice,setNotice] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Copied. Review before sharing.')
    } catch {
      setNotice('Select the text above and copy it manually.')
    }
  }
  return <details>
    <summary>Prepare a question for {office}</summary>
    <label>{label}<textarea readOnly rows={8} value={text} onFocus={event=>event.target.select()}/></label>
    <div className="project-actions">
      <button type="button" onClick={copy}>Copy inquiry</button>
      <a href={href} target="_blank" rel="noreferrer">{office}</a>
    </div>
    <p role="status">{notice}</p>
  </details>
}
