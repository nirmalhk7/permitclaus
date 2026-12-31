import L from 'leaflet'
import { useEffect, useMemo, useRef, useState } from 'react'
import { parcelBoundary } from './parcel-boundary.mjs'

import dynamic from 'next/dynamic'

const Neighborhood = dynamic(() => import('./Neighborhood'), {ssr:false})

const layers = {
  Aerial: ['https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', 'USGS · The National Map', 16],
  Streets: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', 19]
}

export default function ParcelMap({place,mode,onModeChange,lot}) {
  const target = useRef(null)
  const map = useRef(null)
  const shape = lot?.shape
  const boundary = useMemo(()=>parcelBoundary(shape),[shape])
  const [label,setLabel] = useState('Looking up lot…')
  const [error,setError] = useState(false)

  useEffect(() => {
    const center = [Number(place.latitude), Number(place.longitude)]
    const view = L.map(target.current, {maxZoom:21}).setView(center,18)
    map.current = view
    L.control.scale({metric:false}).addTo(view)
    const resize = new ResizeObserver(()=>view.invalidateSize())
    resize.observe(target.current)
    return () => {
      resize.disconnect()
      view.remove()
    }
  }, [place])

  useEffect(() => {
    const view = map.current
    const overlay = L.layerGroup().addTo(view)
    const polygon = boundary?.coordinates?.length && L.geoJSON(boundary,{style:{color:'#0658eb',weight:4,fillOpacity:0.16}})
    if (polygon && polygon.getBounds().isValid()) {
      L.geoJSON(boundary,{style:{color:'white',weight:7,fill:false}}).addTo(overlay)
      polygon.addTo(overlay)
      view.fitBounds(polygon.getBounds(),{padding:[60,85],maxZoom:20,animate:false})
      setLabel('Approximate lot boundary · '+place.parcel_number)
    } else {
      const center = [Number(place.latitude), Number(place.longitude)]
      L.circleMarker(center,{color:'white',weight:3,fillColor:'#155af0',fillOpacity:1,radius:8}).addTo(overlay)
      setLabel(lot === undefined ? 'Looking up lot…' : 'Address point only · Lot boundary unavailable')
    }
    return () => { overlay.remove() }
  }, [place,lot,boundary])

  useEffect(()=>{
    setError(false)
    if (mode === '3D') return
    const [url,attribution,maxNativeZoom] = layers[mode]
    const tiles = L.tileLayer(url,{attribution,maxNativeZoom,maxZoom:21})
    const failed = new Set()
    const sync = () => setError(failed.size > 0)
    const markFailed = event => {
      failed.add(event.tile)
      sync()
    }
    const clearFailed = event => {
      failed.delete(event.tile)
      sync()
    }
    tiles.on('tileerror',markFailed)
    tiles.on('tileload tileunload',clearFailed)
    tiles.addTo(map.current)
    return () => {
      tiles.off('tileerror',markFailed)
      tiles.off('tileload tileunload',clearFailed)
      tiles.remove()
    }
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
