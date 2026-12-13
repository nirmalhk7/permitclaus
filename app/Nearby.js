import { nearest } from './nearest.mjs'
// OpenStreetMap, ODbL, 2026-06-01. Overpass bounds 37.65,-122.54,37.85,-122.32.
// amenity=hospital, shop=mall (area centers), highway=bus_stop (nodes).
// Excludes outpatient/closed campuses, a care center and a connecting footbridge.
import places from './places.json'

const icons = {
  Hospital: 'M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16M2 21h20M12 6v6M9 9h6M9 21v-5h6v5',
  Mall: 'M4 8h16l1 13H3L4 8Zm4 2V7a4 4 0 1 1 8 0v3',
  'Bus stop': 'M5 19v2m14-2v2M4 15V6q0-4 8-4t8 4v10q0 3-3 3H7q-3 0-3-3ZM4 6h16M4 13h16M8 16h.5m7 0h.5'
}

export default function Nearby({place}) {
  return <aside aria-label="Nearby" className="info-card nearby">
    <h2>Nearby</h2>
    <p>Straight-line distances from this address</p>
    <dl>
      {Object.entries(icons).map(([category, path]) => {
        const match = nearest(place, places[category])
        return <div key={category}>
          <dt>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={path} />
            </svg>
            {category}
          </dt>
          <dd>
            {match ? <>
              <strong>{match.distance}</strong>
              <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(match.lat + ',' + match.lon)} target="_blank" rel="noreferrer">
                {match.name}
              </a>
            </> : 'Location unavailable'}
          </dd>
        </div>
      })}
    </dl>
    <small>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · Jun 2026</small>
  </aside>
}
