import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import PermitClaus from './PermitClaus'
import ProjectBrief from './ProjectBrief'
import { parcelIdentity, storageKey } from './projects/brief.mjs'

const Nearby = dynamic(() => import('./Nearby'))
const ParcelMap = dynamic(() => import('./ParcelMap'), { ssr: false })

function ParcelDetails({id, lot, onRetry}) {
  const help = useRef(null)
  const [trigger, setTrigger] = useState(null)
  const showZoning = Boolean(trigger)
  useEffect(() => {
    if (!showZoning) return
    function dismiss(event) {
      if (event.type === 'keydown' ? event.key === 'Escape' : !help.current?.contains(event.target)) {
        setTrigger(null)
      }
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', dismiss)
    }
  }, [showZoning])
  const zoning = [lot?.zoning_code, lot?.zoning_district].filter(Boolean).join(' · ')
  const bounds = lot?.boundsFeet
  return <aside className="info-card parcel-details" aria-label="Parcel details">
    <h2>Parcel details</h2>
    {lot === undefined ? <p>Looking up city records…</p> : <>
      {!id && <p>No parcel ID in the city address record.</p>}
      {onRetry && <p role="status">Couldn’t load the city record.{' '}
        <button className="retry-lot" onClick={onRetry}>Retry parcel lookup</button>
      </p>}
      <dl>
        <dt>Zoning districts</dt>
        <dd>
          {zoning || 'Unavailable'}
          {zoning && <span ref={help}
            onMouseEnter={() => setTrigger(current => current || 'hover')}
            onMouseLeave={() => setTrigger(current => current === 'hover' ? null : current)}
            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setTrigger(null) }}>
            <button className="zoning-info" aria-label="Explain zoning" aria-expanded={showZoning}
              aria-controls="zoning-help" aria-describedby="zoning-description"
              onFocus={() => setTrigger(current => current || 'focus')}
              onClick={() => setTrigger(current => current === 'click' ? null : 'click')}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.6"/>
                <circle cx="10" cy="6.5" r="1.1" fill="currentColor"/>
                <path d="M10 10v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
              </svg>
            </button>
            <span id="zoning-help" hidden={!showZoning}>
              <span role="tooltip" id="zoning-description">
                {lot.zoning_code === 'P'
                  ? 'P stands for Public. San Francisco uses this district for government-owned land in public use, including open space.'
                  : 'This is the zoning designation San Francisco records for this lot. It helps determine which uses are allowed. See SF Planning above for the property’s rules.'}
              </span>
              {lot.zoning_code === 'P' && <a href="https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-50175" target="_blank" rel="noreferrer">SF Planning Code § 211</a>}
            </span>
          </span>}
        </dd>
        <dt>Lot dimensions</dt>
        <dd>{bounds ? bounds.join(' × ') + ' ft' : 'Unavailable'}</dd>
      </dl>
      {bounds && <p>Approximate bounds of the smallest rectangle enclosing the mapped lot.</p>}
    </>}
    <small>
      <a href={id ? 'https://data.sf.gov/resource/acdm-wktn.json?active=true&blklot='+encodeURIComponent(id) : 'https://data.sf.gov/d/acdm-wktn'} target="_blank" rel="noreferrer">DataSF parcels</a>
      {lot?.data_as_of && ' · '+lot.data_as_of.slice(0,10)}
    </small>
  </aside>
}

export default function Property({place,mode,onModeChange,searchVersion}) {
  const id = place.parcel_number
  const [lot,setLot] = useState(id ? undefined : null)
  const [request,setRequest] = useState(0)
  const [failed,setFailed] = useState(false)
  function retry() {
    setFailed(false)
    setLot(undefined)
    setRequest(value => value + 1)
  }
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    let timer
    async function load(canRetry) {
      try {
        const response = await fetch('/api/lot?id='+encodeURIComponent(id)+'&details=1', {signal:controller.signal})
        if (response.status >= 500) throw new Error('Parcel service unavailable')
        const record = response.ok ? await response.json() : null
        if (!controller.signal.aborted) setLot(record)
      } catch {
        if (controller.signal.aborted) return
        if (canRetry) {
          timer = setTimeout(() => load(false), 500)
          return
        }
        setFailed(true)
        setLot(null)
      }
    }
    load(true)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [id,request])

  const parcel = parcelIdentity(place, lot)
  return <div className="property">
    <div className="map-column">
      <ParcelMap place={place} mode={mode} onModeChange={onModeChange} lot={lot}/>
    </div>
    <div className="sidebar">
      <ParcelDetails id={id} lot={lot} onRetry={failed ? retry : null}/>
      {lot !== undefined && <a className="project-jump" href="#project-brief">Open project brief ↓</a>}
      <Nearby place={place}/>
      <PermitClaus key={searchVersion} place={place} lot={lot}/>
    </div>
    {lot !== undefined && <ProjectBrief key={storageKey(parcel)} parcel={parcel}/>}
  </div>
}
