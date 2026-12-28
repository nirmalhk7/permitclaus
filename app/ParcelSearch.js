'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { HolidayScene, Ornament, Snow } from './Holiday'
import Skyline from './Skyline'

const Property = dynamic(() => import('./Property'), {
  loading: () => <p role="status">Loading parcel details…</p>
})

const views = ['Aerial', 'Streets', '3D']
const noMatches = 'No matches. Enter a San Francisco address and check the ZIP code.'

function pushLocation(row, mode) {
  const url = new URL(window.location.href)
  url.searchParams.set('address', row.address)
  url.searchParams.set('id', row.eas_baseid)
  url.searchParams.set('view', mode.toLowerCase())
  if (url.href !== window.location.href) window.history.pushState(null, '', url)
}

export default function ParcelSearch() {
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState([])
  const [active, setActive] = useState(-1)
  const [place, setPlace] = useState(null)
  const [searchVersion, setSearchVersion] = useState(0)
  const [mode, setMode] = useState('Aerial')
  const [status, setStatus] = useState('')
  const pending = useRef()
  const input = useRef()
  const currentPlace = useRef(null)
  const newParcelView = useRef('Aerial')

  useEffect(() => {
    currentPlace.current = place
  }, [place])

  function close() {
    newParcelView.current = 'Aerial'
    clearTimeout(pending.current?.timer)
    pending.current?.abort()
    setMatches([])
    setStatus('')
    setActive(-1)
  }

  useEffect(() => {
    function restore() {
      close()
      const params = new URLSearchParams(window.location.search)
      const address = params.get('address')?.trim() || ''
      const requested = params.get('view')?.toLowerCase()
      const view = views.find(name => name.toLowerCase() === requested) || 'Aerial'
      setMode(view)
      setQuery(address)
      const id = params.get('id')
      const current = currentPlace.current
      if (current && current.address === address && String(current.eas_baseid) === id) return
      setPlace(null)
      if (address) lookup(address, true, {id,view})
    }
    restore()
    window.addEventListener('popstate', restore)
    return () => {
      window.removeEventListener('popstate', restore)
      clearTimeout(pending.current?.timer)
      pending.current?.abort()
    }
  }, [])

  function select(row) {
    const nextMode = row.eas_baseid === place?.eas_baseid ? mode : newParcelView.current
    close()
    pushLocation(row, nextMode)
    setMode(nextMode)
    setPlace(row)
    setSearchVersion(version => version + 1)
    setQuery(row.address)
    input.current.blur()
  }

  function lookup(value, submit, locationParams) {
    close()
    const term = value.trim()
    if (!term) {
      if (submit) input.current.focus()
      return
    }
    if (!submit && term.length < 3) return
    const request = new AbortController()
    pending.current = request
    request.timer = setTimeout(async () => {
      setStatus('Searching…')
      try {
        const response = await fetch('/api/search?q=' + encodeURIComponent(term), { signal: request.signal })
        if (!response.ok) throw new Error()
        const rows = await response.json()
        if (request.signal.aborted) return
        if (locationParams) {
          const {id,view} = locationParams
          const exact = rows.filter(item => item.exact && (id === null || String(item.eas_baseid) === id))
          if (exact.length === 1) {
            const [row] = exact
            setPlace(row)
            setQuery(row.address)
            setStatus('')
          } else if (id === null && exact.length > 1) {
            newParcelView.current = view
            setMatches(exact)
            setStatus('Select the matching parcel.')
          } else {
            setStatus(noMatches)
          }
          return
        }
        const exact = rows.filter(row => row.exact)
        if (submit && (rows.length === 1 || exact.length === 1)) return select(exact[0] || rows[0])
        setMatches(rows)
        setStatus(rows.length ? '' : noMatches)
      } catch {
        if (!request.signal.aborted) setStatus('City address search unavailable. Try again.')
      }
    }, submit ? 0 : 250)
  }

  function keyboard(event) {
    if (event.key === 'Escape') close()
    if (!matches.length || !['ArrowDown','ArrowUp'].includes(event.key)) return
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    setActive((active < 0 && step < 0) ? matches.length - 1 : (active + step + matches.length) % matches.length)
  }

  const wordmark = <>Permit <span className="holiday-claus">Claus{place && <Ornament kind="hat" className="wordmark-hat"/>}</span></>
  return <main className={place ? 'results' : 'home'}>
    <Snow />
    <header>
      {!place && <HolidayScene><Skyline /></HolidayScene>}
      <h1>{place ? <a href="/">{wordmark}</a> : wordmark}</h1>
      <form role="search" onSubmit={event => {
        event.preventDefault()
        if (matches[active]) select(matches[active])
        else lookup(query, true)
      }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close() }}>
        <div className="bar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg>
          <input ref={input} aria-label="San Francisco address" role="combobox" aria-autocomplete="list"
            aria-controls="addresses" aria-expanded={!!matches.length} autoComplete="off" enterKeyHint="search"
            aria-activedescendant={active < 0 ? undefined : 'row'+active}
            placeholder="Search a San Francisco address" value={query}
            onChange={event => { setQuery(event.target.value); lookup(event.target.value, false) }}
            onKeyDown={keyboard} onFocus={event => {if (place) event.target.select()}} />
          <button aria-label="Search" onMouseDown={event=>event.preventDefault()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
          </button>
        </div>
        <div className="dropdown" hidden={!matches.length && !status}>
          <div role="status">{status}</div>
          <div id="addresses" role="listbox" aria-label="Address matches">
            {matches.map((row,i)=><div key={i} role="option" id={'row'+i} aria-selected={active===i}
              onMouseDown={event=>event.preventDefault()} onClick={()=>select(row)}>
              {row.address} <small>San Francisco, CA {row.zip_code}</small>
            </div>)}
          </div>
        </div>
      </form>
      {place && <HolidayScene />}
      {!place && <div className="home-guide">
        <p>Explore San Francisco parcels, zoning and surrounding buildings.</p>
        <a href="/guide">How to research a San Francisco parcel</a>
      </div>}
    </header>
    {place && <section>
      <div className="details">
        <div><h2>{place.address}</h2>San Francisco, CA {place.zip_code}</div>
        <a href={'https://sfplanninggis.org/pim?search='+encodeURIComponent(place.address)} target="_blank" rel="noreferrer">SF Planning ↗</a>
      </div>
      <Property key={place.eas_baseid + ':' + (place.parcel_number || '')} place={place} searchVersion={searchVersion} mode={mode} onModeChange={next => {
        pushLocation(place, next)
        setMode(next)
      }}/>
    </section>}
  </main>
}
