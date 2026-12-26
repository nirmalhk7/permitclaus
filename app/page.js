import ParcelSearch from './ParcelSearch'
import { publicPage, siteName, siteOrigin } from './seo'

export const metadata = publicPage(
  '/',
  'Permit Claus | San Francisco Parcel Map',
  'Search a San Francisco address to explore parcel boundaries, zoning, lot dimensions, aerial imagery and a shareable 3D neighborhood view.'
)

export default function Home() {
  const website = { '@context': 'https://schema.org', '@type': 'WebSite', name: siteName, url: siteOrigin + '/' }

  return <>
    <script type="application/ld+json">{JSON.stringify(website)}</script>
    <ParcelSearch />
  </>
}
