import '@fontsource-variable/manrope'
import 'leaflet/dist/leaflet.css'
import '@fontsource-variable/fraunces'
import './style.css'
import './holiday.css'

export default function Layout({ children }) {
  return <html lang="en"><body>{children}</body></html>
}
