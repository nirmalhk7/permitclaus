import { useState } from 'react'
import { usePendingEvidence } from './usePendingEvidence'
import { evidenceRevision } from './projects/evidence.mjs'

export function useProjectEvidence(project,onSave) {
  const [status,setStatus] = useState('')
  const {start,finish} = usePendingEvidence(project.revision, setStatus)
  async function load() {
    const request = start()
    setStatus('Retrieving official parcel evidence…')
    const params = new URLSearchParams({address:project.parcel.address,id:project.parcel.easId,revision:evidenceRevision(project)})
    try {
      const response = await fetch('/api/evidence?'+params,{signal:request.signal})
      if (!response.ok) throw new Error()
      const result = await response.json()
      if (!request.signal.aborted) {
        const saved = onSave(result)
        setStatus(saved ? '' : 'Evidence was retrieved but could not be saved.')
      }
    } catch {
      if (!request.signal.aborted) setStatus('Parcel evidence unavailable. Try again or ask SF Planning to confirm the records.')
    } finally {
      finish(request)
    }
  }

  return {status,load}
}
