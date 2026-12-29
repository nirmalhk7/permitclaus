export const siteName = 'Permit Claus'
export const siteOrigin = 'https://permitclaus.nirmalhk7.com'

export function publicPage(path, title, description) {
  const url = new URL(path, siteOrigin).href
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName, url, title, description },
    twitter: { card: 'summary', title, description }
  }
}
