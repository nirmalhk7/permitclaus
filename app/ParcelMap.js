import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'

import dynamic from 'next/dynamic'

const Neighborhood = dynamic(() => import('./Neighborhood'), {ssr:false})

const layers = {
  Aerial: ['https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', 'USGS · The National Map', 16],
  Streets: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', 19]
}

export default function ParcelMap({place,mode,onModeChange}) {
  const target = useRef(null)
  const map = useRef(null)
  const [boundary,setBoundary] = useState(null)
  const [label,setLabel] = useState('Looking up lot…')
  const [error,setError] = useState(false)

  useEffect(() => {
    const center = [Number(place.latitude), Number(place.longitude)]
    const view = L.map(target.current, {maxZoom:21}).setView(center,18)
    map.current = view
    L.control.scale({metric:false}).addTo(view)
    const marker = L.circleMarker(center,{color:'white',weight:3,fillColor:'#155af0',fillOpacity:1,radius:8}).addTo(view)
    const controller = new AbortController()
    async function outline() {
      try {
        if (!place.parcel_number) throw new Error()
        const response = await fetch('/api/lot?id='+encodeURIComponent(place.parcel_number),{signal:controller.signal})
        const shape = await response.json()
        if (!shape?.coordinates?.length) throw new Error()
        if (controller.signal.aborted) return
        const lot = L.geoJSON(shape,{style:{color:'#0658eb',weight:4,fillOpacity:0.16}})
        const bounds = lot.getBounds()
        if (!bounds.isValid()) throw new Error()
        marker.remove()
        setBoundary(shape)
        L.geoJSON(shape,{style:{color:'white',weight:7,fill:false}}).addTo(view)
        lot.addTo(view)
        view.fitBounds(bounds,{padding:[60,85],maxZoom:20,animate:false})
        setLabel('Approximate lot boundary · '+place.parcel_number)
      } catch {
        if (!controller.signal.aborted) setLabel('Address point only · Lot boundary unavailable')
      }
    }
    outline()
    const resize = new ResizeObserver(()=>view.invalidateSize())
    resize.observe(target.current)
    return () => {
      controller.abort()
      resize.disconnect()
      view.remove()
    }
  }, [place])

  useEffect(()=>{
    setError(false)
    if (mode === '3D') return
    const [url,attribution,maxNativeZoom] = layers[mode]
    const tiles = L.tileLayer(url,{attribution,maxNativeZoom,maxZoom:21})
    tiles.on('tileerror',()=>setError(true))
    tiles.addTo(map.current)
    return () => { tiles.off('tileerror'); tiles.remove() }
  },[mode,place])

  return <>
    <div className="mapbox">
      <div ref={target} className="map" style={{visibility:mode === '3D' ? 'hidden' : 'visible'}} role="region" aria-label="Parcel map" />
       {mode === '3D' && <Neighborhood place={place} boundary={boundary} />}
      <div className="switch">
        {[...Object.keys(layers),'3D'].map(name=><button key={name} aria-pressed={name===mode} onClick={()=>onModeChange(name)}>{name}</button>)}
      </div>
    </div>
    <footer aria-live="polite">{label} · <a href="https://data.sf.gov/d/acdm-wktn">DataSF</a>
      {error && <div>Some map tiles failed to load. Try the other view.</div>}
    </footer>
  </>
}
