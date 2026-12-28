import { useEffect, useRef } from 'react'

export function usePendingEvidence(revision, setStatus) {
  const pending = useRef(null)
  useEffect(() => {
    if (pending.current?.signal.aborted) {
      pending.current = null
      setStatus('')
    }
    return () => pending.current?.abort()
  }, [revision, setStatus])
  function start() {
    pending.current?.abort()
    const request = new AbortController()
    pending.current = request
    return request
  }
  function finish(request) {
    if (pending.current === request && !request.signal.aborted) pending.current = null
  }
  return {start,finish}
}
