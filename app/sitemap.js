import { siteOrigin } from './seo'

export default function sitemap() {
  return ['/', '/guide'].map(path => ({ url: siteOrigin + path }))
}
