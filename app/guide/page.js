import { publicPage } from '../seo'
import styles from './guide.module.css'

export const metadata = publicPage(
  '/guide',
  'How to Research a San Francisco Parcel | Permit Claus',
  'Find a San Francisco parcel by street address, read its mapped boundary and zoning, and check the underlying records with SF Planning.'
)

export default function ParcelGuide() {
  return <main className={styles.guide}>
    <nav aria-label="Parcel guide navigation"><a href="/">Open the San Francisco parcel map</a></nav>
    <h1>How to research a San Francisco parcel</h1>
    <p>Use Permit Claus to identify a lot and gather records before planning work on the property.</p>

    <h2>Find the right lot</h2>
    <p>Enter a San Francisco street address and select the matching result. Check the displayed address and parcel boundary. When the boundary is unavailable, the map shows an address point. For the underlying boundary records, see <a href="https://data.sfgov.org/d/acdm-wktn">DataSF’s parcel dataset</a>.</p>

    <h2>Compare the map views</h2>
    <p>Switch between Aerial, Streets and 3D to see the lot in context. The 3D view and mapped dimensions are approximate. Copy the browser URL to share the same address and view.</p>

    <h2>Check zoning and permit records</h2>
    <p>Compare the zoning shown in Permit Claus with the city’s <a href="https://sfplanninggis.org/pim/">Property Information Map</a>, which also includes permit and historic preservation records. Review <a href="https://sfplanning.org/permits">SF Planning’s permit guidance</a> before relying on a mapped measurement or starting an application.</p>
  </main>
}
